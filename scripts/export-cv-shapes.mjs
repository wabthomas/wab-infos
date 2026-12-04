import fs from 'node:fs';
const file = 'apps/redaction/src/lib/redaction/rh/cv.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace('interface SectionShape {', 'export interface SectionShape {');
text = text.replace('const SHAPES: Record<CvSectionKind, SectionShape> = {', 'export const CV_SECTION_SHAPES: Record<CvSectionKind, SectionShape> = {');
text = text.replaceAll('SHAPES[kind]', 'CV_SECTION_SHAPES[kind]');
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes('export const CV_SECTION_SHAPES') ? 'OK' : 'MISS');
