import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error jsdom types are optional
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { compileMtrx, formatMtrx } from '../src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function mountSrc(src: string) {
  const res = compileMtrx(src);
  expect(res.diagnostics).toEqual([]);
  const dom = new JSDOM('<!DOCTYPE html><html lang="fr"><body><div id="app"></div></body></html>', { url: 'http://localhost/' });
  const body = res.output!.js.replace(/^export default mount;\s*$/m, '').replace(/^export (const|function)/gm, '$1');
  const run = new Function('window', 'document', 'location', 'localStorage', `${body}\nreturn mount("#app");`);
  const app = run(dom.window, dom.window.document, dom.window.location, dom.window.localStorage);
  const doc = dom.window.document;
  return { res, doc, app, dom, text: (sel: string) => [...doc.querySelectorAll(sel)].map((e) => e.textContent) };
}
const codes = (src: string) => compileMtrx(src).diagnostics.map((d) => d.message);

describe('Texte interpolé', () => {
  it('suit les signaux dans un texte, un bouton et une étiquette', () => {
    const { text, app } = mountSrc(`$n=2; $x="a";
[M .t"{$n} sur {$n+1}" !($n=$n+1)"Ajouter ({$n})" P($n,10)"Étape {$n}" L"App {$x}"]`);
    expect(text('.t')).toEqual(['2 sur 3']);
    app.signals.$n.set(5);
    expect(text('.t')).toEqual(['5 sur 6']);
    expect(text('.mtrx-btn')).toEqual(['Ajouter (5)']);
    expect(text('.mtrx-progress-head span:first-child')).toEqual(['Étape 5']);
    app.signals.$x.set(null);
    expect(text('.mtrx-logo')).toEqual(['App ']);
  });

  it('laisse intacts les textes sans expression et n’exécute pas de HTML', () => {
    const { text, doc } = mountSrc(`$n="<img src=x>"; [M .a"{}" .b"5 $9 {" .c"{$n}"]`);
    expect(text('.a, .b, .c')).toEqual(['{}', '5 $9 {', '<img src=x>']);
    expect(doc.querySelector('.c img')).toBeNull();
  });
});

describe('Listes', () => {
  const T = 'T It{id:num,t:str,p:num}\n$xs:It[]=It[[1,"b",3],[2,"a",9],[3,"c",5]]; ~d=0; $q="";\n';

  it('boucle sur une expression avec un gabarit écrit sur place', () => {
    const { text } = mountSrc(`[M (["x","y"])|*{b.k:"{it}!"}]`);
    expect(text('.k')).toEqual(['x!', 'y!']);
  });

  it('trie, inverse le tri et garde la source intacte', () => {
    const { text, app } = mountSrc(`${T}[M $xs|s(it.t,~d)|*{i.k:.t}]`);
    expect(text('.k')).toEqual(['a', 'b', 'c']);
    app.signals['~d'].set(true);
    expect(text('.k')).toEqual(['c', 'b', 'a']);
    expect(app.signals.$xs.get().map((x: { t: string }) => x.t)).toEqual(['b', 'a', 'c']);
  });

  it('affiche l’état vide quand le filtre ne garde rien', () => {
    const { text, app } = mountSrc(`${T}[M $xs|f(has(it.t,$q))|*{i.k:.t}:"Rien pour {$q}"]`);
    expect(text('.mtrx-empty')).toEqual([]);
    app.signals.$q.set('zzz');
    expect(text('.mtrx-empty')).toEqual(['Rien pour zzz']);
    expect(text('.k')).toEqual([]);
  });

  it('utilise les paramètres du composant', () => {
    const { text } = mountSrc(`C Tags(xs:str[]){ (xs)|*{b.k:.(it)} }\n[M <Tags(["u","v"])>]`);
    expect(text('.k')).toEqual(['u', 'v']);
  });
});

describe('Tableau et pagination', () => {
  const P = `T P{id:num,n:str,amt:num}\n$p:P[]=P[[1,"Léa Roy",30],[2,"Ana Li",200],[3,"Zoé Om",9]]; $hit=0; $q="";\n`;

  it('trie au clic, nombres décroissants puis texte de A à Z, sur la valeur brute', () => {
    const { doc, text } = mountSrc(`${P}[M $p|*T{"Nom">b:.n,"Total".num:.(m$(it.amt)),"">button:"x"}]`);
    const [nom, total] = [...doc.querySelectorAll<HTMLButtonElement>('th button')];
    expect(doc.querySelectorAll('th')).toHaveLength(3);
    expect(doc.querySelectorAll('th button')).toHaveLength(2);
    total.click();
    expect(text('td b')).toEqual(['Ana Li', 'Léa Roy', 'Zoé Om']);
    expect(total.parentElement!.getAttribute('aria-sort')).toBe('descending');
    total.click();
    expect(text('td b')).toEqual(['Zoé Om', 'Léa Roy', 'Ana Li']);
    nom.click();
    expect(text('td b')).toEqual(['Ana Li', 'Léa Roy', 'Zoé Om']);
    expect(total.parentElement!.hasAttribute('aria-sort')).toBe(false);
  });

  it('ouvre une ligne et affiche l’état vide sur toute la largeur', () => {
    const { doc, app, text } = mountSrc(`${P}[M $p|f(has(it.n,$q))|*T[it.id===2?"on":""]@($hit=it.id){"Nom":.n,"Total":.amt}:"Rien"]`);
    doc.querySelectorAll<HTMLElement>('tbody tr')[1].click();
    expect(app.signals.$hit.get()).toBe(2);
    expect(doc.querySelectorAll('tbody tr.on')).toHaveLength(1);
    app.signals.$q.set('zz');
    expect(text('td[colspan="2"] .mtrx-empty')).toEqual(['Rien']);
  });

  it('pagine et revient au début quand le filtre change', () => {
    const { doc, app, text } = mountSrc(`${P}[M $p|f(has(it.n,$q))|p(2)|*{i.k:.n}]`);
    const [prev, next] = [...doc.querySelectorAll<HTMLButtonElement>('.mtrx-pager button')];
    expect(text('.k')).toEqual(['Léa Roy', 'Ana Li']);
    expect(prev.disabled).toBe(true);
    next.click();
    expect(text('.k')).toEqual(['Zoé Om']);
    expect(text('.mtrx-pager span')).toEqual(['3–3 sur 3']);
    expect(next.disabled).toBe(true);
    app.signals.$q.set('a');
    expect(text('.k')).toEqual(['Léa Roy', 'Ana Li']);
    expect(doc.querySelector<HTMLElement>('.mtrx-pager')!.style.display).toBe('none');
  });

  it('vérifie les colonnes', () => {
    expect(codes(`${P}[M $p|*T{"Nom":.nm}]`)[0]).toContain("'nm'");
    expect(codes(`${P}[M $p|*T{:.n}]`)[0]).toContain('starts with its header');
  });
});

describe('Boîte à outils livrée à la demande', () => {
  it('n’ajoute une classe ou une fonction que si l’app s’en sert', () => {
    const bare = compileMtrx('[M "x"]').output!;
    expect(bare.css).not.toMatch(/\n\.pill|\.av\{|mtrx-tbl|mtrx-pager/);
    expect(bare.js).not.toMatch(/const (ini|hue|csv|up|tog|wait) =/);
    const rich = compileMtrx('$n="Léa Roy"; [M .pill.ok"Payé" .av"{ini($n)}"]').output!;
    expect(rich.css).toContain('.pill.ok');
    expect(rich.js).toContain('const ini =');
    expect(rich.js).not.toContain('const csv =');
  });

  it('laisse la priorité à une fonction du même nom', () => {
    const { text } = mountSrc('fn ini(s:str)=>"perso " + s\n[M .a"{ini(\'x\')}"]');
    expect(text('.a')).toEqual(['perso x']);
  });

  it('modifie, retire et bascule par identifiant', () => {
    const { app, doc } = mountSrc(`T P{id:num,n:str}
$p:P[]=P[[1,"a"],[2,"b"],[3,"c"]]; $s:num[]=[];
[M !($p=up($p,[1,3],{n:"z"}))"u" !($p=rm($p,[1,2]))"r" !($s=tog($s,4))"t"]`);
    const [u, r, t] = [...doc.querySelectorAll<HTMLButtonElement>('.mtrx-btn')];
    u.click();
    expect(app.signals.$p.get().map((x: { n: string }) => x.n)).toEqual(['z', 'b', 'z']);
    r.click();
    expect(app.signals.$p.get()).toEqual([{ id: 3, n: 'z' }]);
    t.click();
    expect(app.signals.$s.get()).toEqual([4]);
    t.click();
    expect(app.signals.$s.get()).toEqual([]);
  });
});

describe('Gabarits', () => {
  it('accepte .classe sans div, ^ pour remonter et les attributs', () => {
    const { doc } = mountSrc(`T P{u:str,n:str}\n$p:P[]=P[["/a.png","A"],["javascript:alert(1)","B"]];
[M $p|*{.card>.in>img[src=it.u][alt=it.n]^^small:"{.n} {it.n}"}]`);
    const [a, b] = [...doc.querySelectorAll('.card')];
    expect(a.outerHTML).toBe('<div class="card"><div class="in"><img src="/a.png" alt="A"></div></div>');
    expect(a.nextElementSibling!.textContent).toBe('A A');
    expect(b.querySelector('img')!.hasAttribute('src')).toBe(false);
  });

  it('signale ce qu’il ne comprend pas', () => {
    expect(codes('$a:any[]=[]; [M $a|*{b.x & i}]')[0]).toContain("Unexpected '& i' in template");
    expect(codes('$a:any[]=[]; [M $a|*{b[onclick="x"]}]')[0]).toContain("'onclick' is not allowed");
  });
});

describe('Blocs', () => {
  it('[.x@(action)] réagit au clic et à Entrée, sans voler le clic d’un bouton interne', () => {
    const { doc, app, dom } = mountSrc(`$n=0; [M [.card@($n=$n+1) "Ouvrir" !($n=$n+10)"Dix"]]`);
    const card = doc.querySelector<HTMLElement>('.mtrx-g.card')!;
    card.click();
    expect(app.signals.$n.get()).toBe(1);
    card.querySelector('button')!.click();
    expect(app.signals.$n.get()).toBe(11);
    card.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter' }));
    expect(app.signals.$n.get()).toBe(12);
    expect(card.getAttribute('role')).toBe('button');
  });

  it('?(a){}:?(b){}:{} n’affiche qu’une branche', () => {
    const { doc, app } = mountSrc(`$k=1; [M ?($k===1){.a"A"}:?($k===2){.b"B"}:{.c"C"}]`);
    const shown = () =>
      ['a', 'b', 'c'].filter((c) => {
        if (!doc.querySelector(`.${c}`)) return false;
        for (let e: HTMLElement | null = doc.querySelector(`.${c}`); e; e = e.parentElement) if (e.style.display === 'none') return false;
        return true;
      });
    expect(shown()).toEqual(['a']);
    app.signals.$k.set(2);
    expect(shown()).toEqual(['b']);
    app.signals.$k.set(3);
    expect(shown()).toEqual(['c']);
  });

  it('prend les options d’un type et garde les mots simples', () => {
    const { text } = mountSrc(`T Cat="Un"|"Deux"\n$a="Un"; $b="x"; [M C$a["Tous",Cat] C$b[x,y]]`);
    expect(text('.mtrx-chip')).toEqual(['Tous', 'Un', 'Deux', 'x', 'y']);
  });
});

describe('css{}', () => {
  it('lit $nom comme une variable, sauf dans une chaîne', () => {
    const css = compileMtrx('css{.a{$gap:4px;color:$acc;padding:calc($gap*2)}.b:after{content:"$5"}}[M "x"]').output!.css;
    expect(css).toContain('--gap:4px;color:var(--acc);padding:calc(var(--gap)*2)');
    expect(css).toContain('content:"$5"');
  });
});

describe('Réactivité', () => {
  it('suit un signal lu pour la première fois dans une branche tardive', () => {
    const { text, app } = mountSrc('$a=0; $b="x"; [M .t"{$a?$b:\'-\'}"]');
    expect(text('.t')).toEqual(['-']);
    app.signals.$a.set(1);
    app.signals.$b.set('y');
    expect(text('.t')).toEqual(['y']);
  });
});

describe('Aide-mémoire du skill', () => {
  it('compile sans diagnostic et fonctionne', () => {
    const skill = fs.readFileSync(path.resolve(HERE, '../../../.agents/skills/mtrx-language/SKILL.md'), 'utf-8');
    const src = /```mtrx\n([\s\S]*?)```/.exec(skill)![1];
    expect(compileMtrx(src, { strictTypeCheck: true }).diagnostics).toEqual([]);
    const { doc, app, text } = mountSrc(src);
    expect(doc.querySelectorAll('tbody tr')).toHaveLength(2);
    app.signals.$q.set('zzz');
    expect(doc.querySelectorAll('tbody .av')).toHaveLength(0);
    expect(doc.body.textContent).toContain('Aucune commande pour « zzz ».');
    expect(text('.card p')[0]).toContain('Payée');
  });
});

describe('Code sans point-virgule', () => {
  it('sépare les affectations ligne par ligne, sans couper une expression qui continue', () => {
    const { app, doc } = mountSrc(`$a=0; $b=""; ~c=0; $d:num[]=[]
fn go(){
   const n = $a + 1
   $a = n
   ~c = true
   $d = [1, 2]
      .map(x => x * n)
   $b = n > 0 ?
      "oui"
      : "non"
}
[M !(go())"go"]`);
    doc.querySelector<HTMLElement>('.mtrx-btn')!.click();
    expect(['$a', '$b', '~c', '$d'].map((k) => app.signals[k].get())).toEqual([1, 'oui', true, [1, 2]]);
  });
});

describe('Branches conditionnelles', () => {
  const src = `T U{name:str,tags:str[]}
$user:U|null=null; $n=0; $log:str[]=[]
fn see(s:str):str{ $log.push(s); return s }
[M ?($user){.n"{see($user.name)}" ($user.tags)|*{i:.(it+$user.name)}}:{.none"Personne"}]`;

  it('ne calculent leur contenu que lorsque la condition tient, et le remettent à jour au retour', () => {
    const { app, text, doc } = mountSrc(src);
    const shown = (sel: string) => (doc.querySelector(sel)?.parentElement as HTMLElement | undefined)?.style.display === '';
    expect([text('.n'), shown('.none')]).toEqual([[], true]);
    app.signals.$user.set({ name: 'Ana', tags: ['a', 'b'] });
    expect([text('.n'), text('i'), shown('.n'), shown('.none')]).toEqual([['Ana'], ['aAna', 'bAna'], true, false]);
    app.signals.$user.set(null);
    expect([shown('.n'), shown('.none')]).toEqual([false, true]);
    app.signals.$user.set({ name: 'Léo', tags: ['c'] });
    expect([text('.n'), text('i'), shown('.n')]).toEqual([['Léo'], ['cLéo'], true]);
    expect([...new Set(app.signals.$log.get() as string[])]).toEqual(['Ana', 'Léo']);
  });

  it('affinent les types, et gardent les erreurs au bon endroit', () => {
    const bad = compileMtrx('$u:{a:num}|null=null\n[M ?($u){\n.x"{$u.b}"\n}:{\n.y"{$u.a}"\n}]', { strictTypeCheck: true });
    expect(bad.diagnostics.map((d) => d.location?.line)).toEqual([3, 5]);
  });
});

describe('Champs et puces', () => {
  it('affichent un libellé différent de la valeur, agissent sur Entrée et suivent `${$x}`', () => {
    const { doc, app, text, dom } = mountSrc(`$f="a"; $n=""; $k=0;
=$t=(\`v\${$k+1}\`)
[M C$f["a":"Un","b":"Deux"] I$n:"Nom"@($k=$k+1) .t"{$t}" html{<button class="x" disabled="{$k<1}">x</button>}]`);
    expect(text('.mtrx-chip')).toEqual(['Un', 'Deux']);
    doc.querySelectorAll<HTMLElement>('.mtrx-chip')[1].click();
    expect(app.signals.$f.get()).toBe('b');
    const x = doc.querySelector<HTMLButtonElement>('.x')!;
    expect(x.disabled).toBe(true);
    doc.querySelector('input')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter' }));
    expect([text('.t')[0], x.disabled]).toEqual(['v2', false]);
  });
});

describe('Groupes sans nom', () => {
  it('lisent `[.a"x" .b"y"]` et `[[…] …]` comme des blocs frères, et posent les styles `["prop:valeur"]`', () => {
    const { doc, text } = mountSrc(`[M [.a"x" .b"y"] [[.c .d"z"] .e"w"] ([3])|*{i["flex-grow:"+it+" on"]}]`);
    expect([text('.a'), text('.b'), text('.d'), text('.e')]).toEqual([['x'], ['y'], ['z'], ['w']]);
    const i = doc.querySelector<HTMLElement>('i')!;
    expect([i.style.flexGrow, i.className]).toEqual(['3', 'on']);
  });
});

describe('Composants', () => {
  it('suivent leurs paramètres, sans confondre un nom de propriété ou une variable locale', () => {
    const { text, app, doc } = mountSrc(`$n=1; $hit="";
C K(v:num,id:str){ .v"{v}" =.o(({v:2,id}).v+id) =.m([9].map(v=>v+1)[0]) !($hit=id+v)"go" }
[M <K($n,"z"+$n)>]`);
    expect([text('.v'), text('.o'), text('.m')]).toEqual([['1'], ['2z1'], ['10']]);
    app.signals.$n.set(7);
    expect([text('.v'), text('.o')]).toEqual([['7'], ['2z7']]);
    doc.querySelector<HTMLElement>('.mtrx-btn')!.click();
    expect(app.signals.$hit.get()).toBe('z77');
  });
});

describe('Vérification des expressions affichées', () => {
  it('repère un nom inconnu partout où du code est affiché ou exécuté', () => {
    const found = codes(`T A{t:str}
$l:A[]=[]; $n:num=1;
C K(v:num){=(v.faux0)}
[M =(faux1) !(faux2())"x" html{<b title="{faux3}" @click="faux4()">{faux5}</b>} ?(faux6){"a"}:{.b"{faux7}"} [.c@(faux8()) "x"] [M3.card $l|s(it.faux9)|*{b:"{.faux10}"}] <K($n)> (faux11)|*{b:"x"}]`);
    const names = new Set(found.flatMap((m) => m.match(/faux\d+/g) ?? []));
    expect(names.size).toBe(12);
  });

  it('comprend qu’un test garantit la valeur', () => {
    expect(codes('T A{t:str}\n$a:A|null=null; fn go(){if($a)toast($a.t)}\n[M !(if($a)toast($a.t))"x" =($a?$a.t:"")]')).toEqual([]);
  });
});

describe('Formateur', () => {
  it('garde le sens des nouvelles formes et reste stable', () => {
    const src = `T Cat="A"|"B"
$c="A"; $l:any[]=[];
[M
[.card@($c="B")
?($c==="A"){
.t"{$c} {m$(2)}"
}:{
"non"
}
([1,2])|s(-it)|*{
.row>b:.(it)
}:"Vide"
C$c[Cat]
]
]`;
    const a = formatMtrx(src);
    expect(a.error).toBeNull();
    expect(formatMtrx(a.code).code).toBe(a.code);
    expect(compileMtrx(a.code).output!.js).toBe(compileMtrx(src).output!.js);
    expect(a.code).toContain('\n      }:{\n         "non"\n');
  });
});
