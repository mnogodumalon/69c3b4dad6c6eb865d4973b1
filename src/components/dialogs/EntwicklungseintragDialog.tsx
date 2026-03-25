import { useState, useEffect, useRef, useCallback } from 'react';
import type { Entwicklungseintrag } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId, createRecordUrl, cleanFieldsForApi, uploadFile, getUserProfile } from '@/services/livingAppsService';
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { IconCamera, IconCircleCheck, IconFileText, IconLoader2, IconPhotoPlus, IconSparkles, IconUpload, IconX } from '@tabler/icons-react';
import { fileToDataUri, extractFromPhoto, extractPhotoMeta, reverseGeocode, dataUriToBlob } from '@/lib/ai';
import { lookupKeys } from '@/lib/formatters';

interface EntwicklungseintragDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (fields: Entwicklungseintrag['fields']) => Promise<void>;
  defaultValues?: Entwicklungseintrag['fields'];
  enablePhotoScan?: boolean;
  enablePhotoLocation?: boolean;
}

export function EntwicklungseintragDialog({ open, onClose, onSubmit, defaultValues, enablePhotoScan = false, enablePhotoLocation = true }: EntwicklungseintragDialogProps) {
  const [fields, setFields] = useState<Partial<Entwicklungseintrag['fields']>>({});
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanSuccess, setScanSuccess] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [usePersonalInfo, setUsePersonalInfo] = useState(() => {
    try { return localStorage.getItem('ai-use-personal-info') === 'true'; } catch { return false; }
  });
  const [showProfileInfo, setShowProfileInfo] = useState(false);
  const [profileData, setProfileData] = useState<Record<string, unknown> | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setFields(defaultValues ?? {});
      setPreview(null);
      setScanSuccess(false);
    }
  }, [open, defaultValues]);
  useEffect(() => {
    try { localStorage.setItem('ai-use-personal-info', String(usePersonalInfo)); } catch {}
  }, [usePersonalInfo]);
  async function handleShowProfileInfo() {
    if (showProfileInfo) { setShowProfileInfo(false); return; }
    setProfileLoading(true);
    try {
      const p = await getUserProfile();
      setProfileData(p);
    } catch {
      setProfileData(null);
    } finally {
      setProfileLoading(false);
      setShowProfileInfo(true);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const clean = cleanFieldsForApi({ ...fields }, 'entwicklungseintrag');
      await onSubmit(clean as Entwicklungseintrag['fields']);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handlePhotoScan(file: File) {
    setScanning(true);
    setScanSuccess(false);
    try {
      const [uri, meta] = await Promise.all([fileToDataUri(file), extractPhotoMeta(file)]);
      if (file.type.startsWith('image/')) setPreview(uri);
      const gps = enablePhotoLocation ? meta?.gps ?? null : null;
      const parts: string[] = [];
      let geoAddr = '';
      if (gps) {
        geoAddr = await reverseGeocode(gps.latitude, gps.longitude);
        parts.push(`Location coordinates: ${gps.latitude}, ${gps.longitude}`);
        if (geoAddr) parts.push(`Reverse-geocoded address: ${geoAddr}`);
      }
      if (meta?.dateTime) {
        parts.push(`Date taken: ${meta.dateTime.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')}`);
      }
      const contextParts: string[] = [];
      if (parts.length) {
        contextParts.push(`<photo-metadata>\nThe following metadata was extracted from the photo\'s EXIF data:\n${parts.join('\n')}\n</photo-metadata>`);
      }
      if (usePersonalInfo) {
        try {
          const profile = await getUserProfile();
          contextParts.push(`<user-profile>\nThe following is the logged-in user\'s personal information. Use this to pre-fill relevant fields like name, email, address, company etc. when appropriate:\n${JSON.stringify(profile, null, 2)}\n</user-profile>`);
        } catch (err) {
          console.warn('Failed to fetch user profile:', err);
        }
      }
      const photoContext = contextParts.length ? contextParts.join('\n') : undefined;
      const schema = `{\n  "datum": string | null, // YYYY-MM-DD\n  "alter_monate": number | null, // Alter in Monaten\n  "gewicht": number | null, // Gewicht (kg)\n  "koerpergroesse": number | null, // Körpergröße (cm)\n  "meilenstein": LookupValue[] | null, // Meilenstein (select one or more keys: "erster_schritt" | "erstes_laecheln" | "erstes_sitzen" | "erstes_krabbeln" | "erstes_stehen" | "erstes_greifen" | "durchschlafen" | "sonstiger_meilenstein" | "erster_zahn" | "erstes_wort") mapping: erster_schritt=Erster Schritt, erstes_laecheln=Erstes Lächeln, erstes_sitzen=Erstes Sitzen, erstes_krabbeln=Erstes Krabbeln, erstes_stehen=Erstes Stehen, erstes_greifen=Erstes Greifen, durchschlafen=Durchschlafen, sonstiger_meilenstein=Sonstiger Meilenstein, erster_zahn=Erster Zahn, erstes_wort=Erstes Wort\n  "notizen": string | null, // Besondere Beobachtungen & schöne Momente\n  "kind_nachname": string | null, // Nachname des Kindes\n  "kind_vorname": string | null, // Vorname des Kindes\n}`;
      const raw = await extractFromPhoto<Record<string, unknown>>(uri, schema, photoContext, DIALOG_INTENT);
      setFields(prev => {
        const merged = { ...prev } as Record<string, unknown>;
        function matchName(name: string, candidates: string[]): boolean {
          const n = name.toLowerCase().trim();
          return candidates.some(c => c.toLowerCase().includes(n) || n.includes(c.toLowerCase()));
        }
        for (const [k, v] of Object.entries(raw)) {
          if (v != null) merged[k] = v;
        }
        return merged as Partial<Entwicklungseintrag['fields']>;
      });
      // Upload scanned file to file fields
      if (file.type.startsWith('image/') || file.type === 'application/pdf') {
        try {
          const blob = dataUriToBlob(uri);
          const fileUrl = await uploadFile(blob, file.name);
          setFields(prev => ({ ...prev, foto: fileUrl }));
        } catch (uploadErr) {
          console.error('File upload failed:', uploadErr);
        }
      }
      setScanSuccess(true);
      setTimeout(() => setScanSuccess(false), 3000);
    } catch (err) {
      console.error('Scan fehlgeschlagen:', err);
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) handlePhotoScan(f);
    e.target.value = '';
  }

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('image/') || file.type === 'application/pdf')) {
      handlePhotoScan(file);
    }
  }, []);

  const DIALOG_INTENT = defaultValues ? 'Entwicklungseintrag bearbeiten' : 'Entwicklungseintrag hinzufügen';

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{DIALOG_INTENT}</DialogTitle>
        </DialogHeader>

        {enablePhotoScan && (
          <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
            <div>
              <div className="flex items-center gap-1.5 font-medium">
                <IconSparkles className="h-4 w-4 text-primary" />
                KI-Assistent
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">Versteht deine Fotos / Dokumente und füllt alles für dich aus</p>
            </div>
            <div className="flex items-start gap-2 pl-0.5">
              <Checkbox
                id="ai-use-personal-info"
                checked={usePersonalInfo}
                onCheckedChange={(v) => setUsePersonalInfo(!!v)}
                className="mt-0.5"
              />
              <span className="text-xs text-muted-foreground leading-snug">
                <Label htmlFor="ai-use-personal-info" className="text-xs font-normal text-muted-foreground cursor-pointer inline">
                  KI-Assistent darf zusätzlich Informationen zu meiner Person verwenden
                </Label>
                {' '}
                <button type="button" onClick={handleShowProfileInfo} className="text-xs text-primary hover:underline whitespace-nowrap">
                  {profileLoading ? 'Lade...' : '(mehr Infos)'}
                </button>
              </span>
            </div>
            {showProfileInfo && (
              <div className="rounded-md border bg-muted/50 p-2 text-xs max-h-40 overflow-y-auto">
                <p className="font-medium mb-1">Folgende Infos über dich können von der KI genutzt werden:</p>
                {profileData ? Object.values(profileData).map((v, i) => (
                  <span key={i}>{i > 0 && ", "}{typeof v === "object" ? JSON.stringify(v) : String(v)}</span>
                )) : (
                  <span className="text-muted-foreground">Profil konnte nicht geladen werden</span>
                )}
              </div>
            )}

            <input ref={fileInputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={handleFileSelect} />
            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileSelect} />

            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => !scanning && fileInputRef.current?.click()}
              className={`
                relative rounded-xl border-2 border-dashed transition-all duration-200 cursor-pointer
                ${scanning
                  ? 'border-primary/40 bg-primary/5'
                  : scanSuccess
                    ? 'border-green-500/40 bg-green-50/50 dark:bg-green-950/20'
                    : dragOver
                      ? 'border-primary bg-primary/10 scale-[1.01]'
                      : 'border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/50'
                }
              `}
            >
              {scanning ? (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center">
                    <IconLoader2 className="h-7 w-7 text-primary animate-spin" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium">KI analysiert...</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Felder werden automatisch ausgefüllt</p>
                  </div>
                </div>
              ) : scanSuccess ? (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="h-14 w-14 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                    <IconCircleCheck className="h-7 w-7 text-green-600 dark:text-green-400" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium text-green-700 dark:text-green-400">Felder ausgefüllt!</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Prüfe die Werte und passe sie ggf. an</p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="h-14 w-14 rounded-full bg-primary/8 flex items-center justify-center">
                    <IconPhotoPlus className="h-7 w-7 text-primary/70" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium">Foto oder Dokument hierher ziehen oder auswählen</p>
                  </div>
                </div>
              )}

              {preview && !scanning && (
                <div className="absolute top-2 right-2">
                  <div className="relative group">
                    <img src={preview} alt="" className="h-10 w-10 rounded-md object-cover border shadow-sm" />
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); setPreview(null); }}
                      className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-muted-foreground/80 text-white flex items-center justify-center"
                    >
                      <IconX className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" className="flex-1 h-9 text-xs" disabled={scanning}
                onClick={e => { e.stopPropagation(); cameraInputRef.current?.click(); }}>
                <IconCamera className="h-3.5 w-3.5 mr-1.5" />Kamera
              </Button>
              <Button type="button" variant="outline" size="sm" className="flex-1 h-9 text-xs" disabled={scanning}
                onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}>
                <IconUpload className="h-3.5 w-3.5 mr-1.5" />Foto wählen
              </Button>
              <Button type="button" variant="outline" size="sm" className="flex-1 h-9 text-xs" disabled={scanning}
                onClick={e => {
                  e.stopPropagation();
                  if (fileInputRef.current) {
                    fileInputRef.current.accept = 'application/pdf,.pdf';
                    fileInputRef.current.click();
                    setTimeout(() => { if (fileInputRef.current) fileInputRef.current.accept = 'image/*,application/pdf'; }, 100);
                  }
                }}>
                <IconFileText className="h-3.5 w-3.5 mr-1.5" />Dokument
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="datum">Datum</Label>
            <Input
              id="datum"
              type="date"
              value={fields.datum ?? ''}
              onChange={e => setFields(f => ({ ...f, datum: e.target.value }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="alter_monate">Alter in Monaten</Label>
            <Input
              id="alter_monate"
              type="number"
              value={fields.alter_monate ?? ''}
              onChange={e => setFields(f => ({ ...f, alter_monate: e.target.value ? Number(e.target.value) : undefined }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="gewicht">Gewicht (kg)</Label>
            <Input
              id="gewicht"
              type="number"
              value={fields.gewicht ?? ''}
              onChange={e => setFields(f => ({ ...f, gewicht: e.target.value ? Number(e.target.value) : undefined }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="koerpergroesse">Körpergröße (cm)</Label>
            <Input
              id="koerpergroesse"
              type="number"
              value={fields.koerpergroesse ?? ''}
              onChange={e => setFields(f => ({ ...f, koerpergroesse: e.target.value ? Number(e.target.value) : undefined }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="meilenstein">Meilenstein</Label>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_erster_schritt"
                  checked={lookupKeys(fields.meilenstein).includes('erster_schritt')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'erster_schritt'] : current.filter(k => k !== 'erster_schritt');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_erster_schritt" className="font-normal">Erster Schritt</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_erstes_laecheln"
                  checked={lookupKeys(fields.meilenstein).includes('erstes_laecheln')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'erstes_laecheln'] : current.filter(k => k !== 'erstes_laecheln');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_erstes_laecheln" className="font-normal">Erstes Lächeln</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_erstes_sitzen"
                  checked={lookupKeys(fields.meilenstein).includes('erstes_sitzen')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'erstes_sitzen'] : current.filter(k => k !== 'erstes_sitzen');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_erstes_sitzen" className="font-normal">Erstes Sitzen</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_erstes_krabbeln"
                  checked={lookupKeys(fields.meilenstein).includes('erstes_krabbeln')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'erstes_krabbeln'] : current.filter(k => k !== 'erstes_krabbeln');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_erstes_krabbeln" className="font-normal">Erstes Krabbeln</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_erstes_stehen"
                  checked={lookupKeys(fields.meilenstein).includes('erstes_stehen')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'erstes_stehen'] : current.filter(k => k !== 'erstes_stehen');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_erstes_stehen" className="font-normal">Erstes Stehen</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_erstes_greifen"
                  checked={lookupKeys(fields.meilenstein).includes('erstes_greifen')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'erstes_greifen'] : current.filter(k => k !== 'erstes_greifen');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_erstes_greifen" className="font-normal">Erstes Greifen</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_durchschlafen"
                  checked={lookupKeys(fields.meilenstein).includes('durchschlafen')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'durchschlafen'] : current.filter(k => k !== 'durchschlafen');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_durchschlafen" className="font-normal">Durchschlafen</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_sonstiger_meilenstein"
                  checked={lookupKeys(fields.meilenstein).includes('sonstiger_meilenstein')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'sonstiger_meilenstein'] : current.filter(k => k !== 'sonstiger_meilenstein');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_sonstiger_meilenstein" className="font-normal">Sonstiger Meilenstein</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_erster_zahn"
                  checked={lookupKeys(fields.meilenstein).includes('erster_zahn')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'erster_zahn'] : current.filter(k => k !== 'erster_zahn');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_erster_zahn" className="font-normal">Erster Zahn</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="meilenstein_erstes_wort"
                  checked={lookupKeys(fields.meilenstein).includes('erstes_wort')}
                  onCheckedChange={(checked) => {
                    setFields(f => {
                      const current = lookupKeys(f.meilenstein);
                      const next = checked ? [...current, 'erstes_wort'] : current.filter(k => k !== 'erstes_wort');
                      return { ...f, meilenstein: next.length ? next as any : undefined };
                    });
                  }}
                />
                <Label htmlFor="meilenstein_erstes_wort" className="font-normal">Erstes Wort</Label>
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="notizen">Besondere Beobachtungen & schöne Momente</Label>
            <Textarea
              id="notizen"
              value={fields.notizen ?? ''}
              onChange={e => setFields(f => ({ ...f, notizen: e.target.value }))}
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="foto">Foto</Label>
            {fields.foto ? (
              <div className="flex items-center gap-3 rounded-lg border p-2">
                <div className="relative h-14 w-14 shrink-0 rounded-md bg-muted overflow-hidden">
                  <div className="absolute inset-0 flex items-center justify-center">
                    <IconFileText size={20} className="text-muted-foreground" />
                  </div>
                  <img
                    src={fields.foto}
                    alt=""
                    className="relative h-full w-full object-cover"
                    onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate text-foreground">{fields.foto.split("/").pop()}</p>
                  <div className="flex gap-2 mt-1">
                    <label
                      className="text-xs text-primary hover:underline cursor-pointer"
                    >
                      Ändern
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const fileUrl = await uploadFile(file, file.name);
                            setFields(f => ({ ...f, foto: fileUrl }));
                          } catch (err) { console.error('Upload failed:', err); }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="text-xs text-muted-foreground hover:text-destructive"
                      onClick={() => setFields(f => ({ ...f, foto: undefined }))}
                    >
                      Entfernen
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <label
                className="flex flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-muted-foreground/25 p-4 cursor-pointer hover:border-primary/50 hover:bg-muted/50 transition-colors"
              >
                <IconUpload size={20} className="text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Datei hochladen</span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const fileUrl = await uploadFile(file, file.name);
                      setFields(f => ({ ...f, foto: fileUrl }));
                    } catch (err) { console.error('Upload failed:', err); }
                  }}
                />
              </label>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="kind_nachname">Nachname des Kindes</Label>
            <Input
              id="kind_nachname"
              value={fields.kind_nachname ?? ''}
              onChange={e => setFields(f => ({ ...f, kind_nachname: e.target.value }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="kind_vorname">Vorname des Kindes</Label>
            <Input
              id="kind_vorname"
              value={fields.kind_vorname ?? ''}
              onChange={e => setFields(f => ({ ...f, kind_vorname: e.target.value }))}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Abbrechen</Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Speichern...' : defaultValues ? 'Speichern' : 'Erstellen'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}