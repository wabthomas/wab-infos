import fs from 'node:fs';
const eol = fs => fs.includes('\r\n') ? '\r\n' : '\n';
// Client load
{
  const file = 'apps/redaction/src/components/redaction/rh/cv-workspace.tsx';
  const newline = eol(fs.readFileSync(file, 'utf8'));
  let lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const start = lines.findIndex(line => line.includes('const response = await fetch(`/api/redaction/rh/cv/${id}`)'));
  if (start < 0) { console.log('MISS_CLIENT'); process.exit(1); }
  lines.splice(start, 2,
    '      const response = await fetch(`/api/redaction/rh/cv/${id}`);',
    '      const raw = await response.text();',
    '      let data: { workspace?: CvWorkspaceData; error?: string } = {};',
    '      try { data = JSON.parse(raw) as typeof data; } catch { setError(`Chargement impossible (${response.status}).`); setWorkspace(null); return; }',
  );
  lines[start + 4] = lines[start + 4].replace("data.error ?? 'Chargement impossible.'", "data.error ?? `Chargement impossible (${response.status}).`");
  fs.writeFileSync(file, lines.join(newline), 'utf8');
  console.log('CLIENT OK');
}
// API log
{
  const file = 'apps/redaction/src/app/api/redaction/rh/cv/[id]/route.ts';
  const newline = eol(fs.readFileSync(file, 'utf8'));
  let lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const idx = lines.findIndex(line => line.trim() === '} catch (error) { return handleError(error); }');
  if (idx < 0) { console.log('MISS_API'); process.exit(1); }
  lines[idx] = "  } catch (error) { console.error('[cv] GET workspace', error); return handleError(error); }";
  fs.writeFileSync(file, lines.join(newline), 'utf8');
  console.log('API OK');
}
