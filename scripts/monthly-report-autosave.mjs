import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/rh/monthly-reports.tsx';
let text = fs.readFileSync(file, 'utf8');
// Ref de dernière sauvegarde, initialisée au chargement.
text = text.replace("  const [message, setMessage] = useRhNotice('success');", "  const [message, setMessage] = useRhNotice('success');\n  const savedFingerprint = useRef('');");
text = text.replace("    setScores(nextScores); setNotes(nextNotes);\n  }, []);", "    setScores(nextScores); setNotes(nextNotes);\n    savedFingerprint.current = JSON.stringify({ scores: nextScores, notes: nextNotes, reportText: next?.reportText ?? '', internalNote: next?.internalNote ?? '' });\n  }, []);");
// act accepte un mode silencieux pour l'auto-sauvegarde.
text = text.replace("  async function act(action: 'save' | 'validate' | 'reopen' | 'cancel') {\n    if (!report) return;", "  async function act(action: 'save' | 'validate' | 'reopen' | 'cancel', silent = false) {\n    if (!report) return;");
text = text.replace("    setBusy(action); setError(''); setMessage('');", "    setBusy(action); if (!silent) { setError(''); setMessage(''); }");
text = text.replace("      setMessage({ save: 'Brouillon enregistrÃ©.', validate: 'Rapport validÃ©. Vous pouvez le tÃ©lÃ©charger ou lâ€™envoyer.', reopen: 'Rapport rouvert en brouillon.', cancel: 'Rapport annulÃ©.' }[action]);", "      if (!silent) setMessage({ save: 'Brouillon enregistrÃ©.', validate: 'Rapport validÃ©. Vous pouvez le tÃ©lÃ©charger ou lâ€™envoyer.', reopen: 'Rapport rouvert en brouillon.', cancel: 'Rapport annulÃ©.' }[action]);");
text = text.replace("    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Action impossible.'); }\n    finally { setBusy(null); }", "    } catch (cause) { if (!silent) setError(cause instanceof Error ? cause.message : 'Action impossible.'); }\n    finally { setBusy(null); }");
// Auto-save debounce après toute modification des notes/appréciations.
const marker = "  async function pdf(): Promise<Blob> {";
const effect = `  // Enregistrement automatique des notes, appréciations et textes du rapport.
  useEffect(() => {
    if (!report || report.status !== 'draft' || busy) return;
    const fingerprint = JSON.stringify({ scores, notes, reportText, internalNote });
    if (fingerprint === savedFingerprint.current) return;
    const timer = window.setTimeout(() => {
      savedFingerprint.current = fingerprint;
      void act('save', true);
    }, 1_500);
    return () => window.clearTimeout(timer);
  }, [scores, notes, reportText, internalNote, report, busy]);

`;
if (!text.includes(marker)) { console.log('MISS_EFFECT'); process.exit(1); }
text = text.replace(marker, effect + marker);
if (!text.includes("import { useCallback, useEffect, useMemo, useState }")) text = text.replace("import { useCallback, useEffect, useMemo, useState }", "import { useCallback, useEffect, useMemo, useRef, useState }");
fs.writeFileSync(file, text, 'utf8');
console.log('AUTOSAVE', text.includes('savedFingerprint.current') && text.includes('act(\'save\', true)') ? 'OK' : 'MISS');
