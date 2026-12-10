import fs from 'node:fs';
// 1) Dates éditables
{
  const file = 'apps/redaction/src/components/redaction/rh/cv-entry-fields.tsx';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace(' placeholder={placeholder} disabled={type === \'date\'}\n        onChange=', ' placeholder={placeholder}\n        onChange=');
  // 2) Éditeur TipTap : ne plus le recréer à chaque frappe.
  text = text.replace("  }, [value === undefined ? '' : value]);", '  }, []);\n\n  useEffect(() => {\n    if (!editor) return;\n    editor.setEditable(!disabled);\n    const next = value || \'\';\n    if (!next && editor.isEmpty) return;\n    if (next !== editor.getHTML()) editor.commands.setContent(next, false);\n  }, [editor, value, disabled]);");
  text = text.replace("import { Link2, Trash2, X } from 'lucide-react';", "import { useEffect } from 'react';\nimport { Link2, Trash2, X } from 'lucide-react';");
  fs.writeFileSync(file, text, 'utf8');
  console.log('FIELDS', text.includes('editor.setEditable') && !text.includes("disabled={type === 'date'}") ? 'OK' : 'MISS');
}
