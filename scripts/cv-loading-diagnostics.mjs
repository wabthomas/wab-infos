import fs from 'node:fs';
// Client : afficher le statut HTTP au lieu d'un message générique.
{
  const file = 'apps/redaction/src/components/redaction/rh/cv-workspace.tsx';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace(
    "      const response = await fetch(`/api/redaction/rh/cv/${id}`);\n      const data = await response.json() as { workspace?: CvWorkspaceData; error?: string };\n      if (!response.ok || !data.workspace) { setError(data.error ?? 'Chargement impossible.'); setWorkspace(null); return; }",
    "      const response = await fetch(`/api/redaction/rh/cv/${id}`);\n      const raw = await response.text();\n      let data: { workspace?: CvWorkspaceData; error?: string } = {};\n      try { data = JSON.parse(raw) as typeof data; } catch { setError(`Chargement impossible (${response.status}).`); setWorkspace(null); return; }\n      if (!response.ok || !data.workspace) { setError(data.error ?? `Chargement impossible (${response.status}).`); setWorkspace(null); return; }",
  );
  text = text.replace("    } catch { setError('Chargement impossible.'); setWorkspace(null); }", "    } catch (cause) { setError(cause instanceof Error ? `Chargement impossible (${cause.message.slice(0, 160)}).` : 'Chargement impossible (réseau).'); setWorkspace(null); }");
  fs.writeFileSync(file, text, 'utf8');
  console.log('CLIENT', text.includes('Chargement impossible (${response.status})') ? 'OK' : 'MISS');
}
// API : journaliser la pile complète de l'échec du workspace.
{
  const file = 'apps/redaction/src/app/api/redaction/rh/cv/[id]/route.ts';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace("  } catch (error) { return handleError(error); }\n}\n\n/** Enregistrement automatique", "  } catch (error) { console.error('[cv] GET workspace', error); return handleError(error); }\n}\n\n/** Enregistrement automatique");
  fs.writeFileSync(file, text, 'utf8');
  console.log('API', text.includes("[cv] GET workspace") ? 'OK' : 'MISS');
}
