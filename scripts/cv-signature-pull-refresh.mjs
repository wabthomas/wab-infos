import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/rh/visual-signature.tsx';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("  function start(event: React.PointerEvent<HTMLCanvasElement>) {\n    if (disabled || (event.pointerType==='mouse' && event.button!==0)) return;", "  function start(event: React.PointerEvent<HTMLCanvasElement>) {\n    if (disabled || (event.pointerType==='mouse' && event.button!==0)) return;\n    event.preventDefault();");
text = text.replace("  function move(event: React.PointerEvent<HTMLCanvasElement>) {\n    if(!drawing.current || disabled)return;", "  function move(event: React.PointerEvent<HTMLCanvasElement>) {\n    if(!drawing.current || disabled)return;\n    event.preventDefault();");
text = text.replace("return <div><p className=\"font-semibold\">Dessinez ou insÃ©rez votre signature dans le cadre :</p>", "return <div className=\"overscroll-contain\" style={{ overscrollBehavior: 'contain' }}><p className=\"font-semibold\">Dessinez ou insÃ©rez votre signature dans le cadre :</p>");
fs.writeFileSync(file, text, 'utf8');
console.log('SIG', text.includes('event.preventDefault()') && text.includes('overscroll-contain') ? 'OK' : 'MISS');
