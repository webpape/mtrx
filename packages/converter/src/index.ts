import fs from 'node:fs';
import path from 'node:path';
import { convertVueToMtrx, VueConvertOptions } from './vue-to-mtrx.js';
import { convertReactToMtrx, ReactConvertOptions } from './react-to-mtrx.js';
import { ConversionResult } from './shared.js';

export * from './shared.js';
export { convertVueToMtrx, type VueConvertOptions } from './vue-to-mtrx.js';
export { convertReactToMtrx, type ReactConvertOptions } from './react-to-mtrx.js';

export function convertFileToMtrx(filePath: string, options: { extraCss?: string } = {}): ConversionResult {
  const absPath = path.resolve(filePath);
  const source = fs.readFileSync(absPath, 'utf-8');
  const ext = path.extname(absPath).toLowerCase();

  if (ext === '.vue') {
    return convertVueToMtrx(source, {
      filename: path.basename(absPath),
      extraCss: options.extraCss,
    });
  }

  if (ext === '.tsx' || ext === '.jsx') {
    return convertReactToMtrx(source, {
      filename: path.basename(absPath),
      baseDir: path.dirname(absPath),
      extraCss: options.extraCss,
    });
  }

  throw new Error(`Unsupported source file extension '${ext}'. Expected .vue, .tsx, or .jsx`);
}
