import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/rh/cv-workspace.tsx';
let text = fs.readFileSync(file, 'utf8');
// état local de signature, rafraîchi immédiatement après validation
text = text.replace("  const [showPreview, setShowPreview] = useState(true);", "  const [showPreview, setShowPreview] = useState(true);\n  const [signature, setSignature] = useState(overview.signature);");
// Remplacer toutes les lectures de overview.signature dans le composant
text = text.replaceAll('overview.signature', 'signature');
fs.writeFileSync(file, text, 'utf8');
console.log('STATE', text.includes('setSignature') && !text.includes('overview.signature') ? 'OK' : 'MISS');
