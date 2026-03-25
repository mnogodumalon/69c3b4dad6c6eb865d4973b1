import { useState, useMemo } from 'react';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Entwicklungseintrag } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';
import { formatDate } from '@/lib/formatters';
import { AI_PHOTO_SCAN } from '@/config/ai-features';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StatCard } from '@/components/StatCard';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EntwicklungseintragDialog } from '@/components/dialogs/EntwicklungseintragDialog';
import {
  IconAlertCircle, IconPlus, IconPencil, IconTrash, IconRuler,
  IconWeight, IconCalendar, IconStar, IconBabyCarriage, IconChevronDown, IconChevronUp,
} from '@tabler/icons-react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';

// Milestone emoji map for visual richness
const MILESTONE_ICONS: Record<string, string> = {
  erster_schritt: '👣',
  erstes_laecheln: '😊',
  erstes_sitzen: '🪑',
  erstes_krabbeln: '🐛',
  erstes_stehen: '🧍',
  erstes_greifen: '✋',
  durchschlafen: '😴',
  sonstiger_meilenstein: '⭐',
  erster_zahn: '🦷',
  erstes_wort: '💬',
};

export default function DashboardOverview() {
  const { entwicklungseintrag, loading, error, fetchAll } = useDashboardData();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editRecord, setEditRecord] = useState<Entwicklungseintrag | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Entwicklungseintrag | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeChild, setActiveChild] = useState<string | null>(null);

  // Collect unique children names
  const children = useMemo(() => {
    const names = new Set<string>();
    entwicklungseintrag.forEach(e => {
      const vorname = e.fields.kind_vorname;
      const nachname = e.fields.kind_nachname;
      if (vorname || nachname) names.add([vorname, nachname].filter(Boolean).join(' '));
    });
    return Array.from(names);
  }, [entwicklungseintrag]);

  // Sort and filter entries
  const sorted = useMemo(() => {
    const entries = activeChild
      ? entwicklungseintrag.filter(e => {
          const name = [e.fields.kind_vorname, e.fields.kind_nachname].filter(Boolean).join(' ');
          return name === activeChild;
        })
      : entwicklungseintrag;
    return [...entries].sort((a, b) => {
      const da = a.fields.datum ?? '';
      const db = b.fields.datum ?? '';
      return db.localeCompare(da);
    });
  }, [entwicklungseintrag, activeChild]);

  // Chart data — weight and height over age
  const chartData = useMemo(() => {
    return [...sorted]
      .filter(e => e.fields.alter_monate != null)
      .sort((a, b) => (a.fields.alter_monate ?? 0) - (b.fields.alter_monate ?? 0))
      .map(e => ({
        alter: e.fields.alter_monate,
        gewicht: e.fields.gewicht ?? null,
        groesse: e.fields.koerpergroesse ?? null,
      }));
  }, [sorted]);

  // Stats
  const latestEntry = sorted[0];
  const totalMilestones = useMemo(() => {
    return entwicklungseintrag.reduce((acc, e) => acc + (e.fields.meilenstein?.length ?? 0), 0);
  }, [entwicklungseintrag]);

  const handleEdit = (record: Entwicklungseintrag) => {
    setEditRecord(record);
    setDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await LivingAppsService.deleteEntwicklungseintragEntry(deleteTarget.record_id);
    setDeleteTarget(null);
    fetchAll();
  };

  const handleDialogClose = () => {
    setDialogOpen(false);
    setEditRecord(null);
  };

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  const hasChart = chartData.length >= 2;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Entwicklungsjournal</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {entwicklungseintrag.length === 0
              ? 'Noch keine Einträge'
              : `${entwicklungseintrag.length} Einträge · ${children.length > 0 ? children.join(', ') : 'Kein Name eingetragen'}`}
          </p>
        </div>
        <Button onClick={() => { setEditRecord(null); setDialogOpen(true); }} className="shrink-0">
          <IconPlus size={16} className="mr-1.5 shrink-0" />
          Neuer Eintrag
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="Einträge gesamt"
          value={String(entwicklungseintrag.length)}
          description="Alle Entwicklungseinträge"
          icon={<IconBabyCarriage size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Meilensteine"
          value={String(totalMilestones)}
          description="Erreichte Meilensteine"
          icon={<IconStar size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Aktuelles Gewicht"
          value={latestEntry?.fields.gewicht != null ? `${latestEntry.fields.gewicht} kg` : '—'}
          description="Letzter Eintrag"
          icon={<IconWeight size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Aktuelle Größe"
          value={latestEntry?.fields.koerpergroesse != null ? `${latestEntry.fields.koerpergroesse} cm` : '—'}
          description="Letzter Eintrag"
          icon={<IconRuler size={18} className="text-muted-foreground" />}
        />
      </div>

      {/* Child filter tabs */}
      {children.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveChild(null)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              activeChild === null
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            Alle
          </button>
          {children.map(name => (
            <button
              key={name}
              onClick={() => setActiveChild(activeChild === name ? null : name)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                activeChild === name
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      {/* Growth Chart */}
      {hasChart && (
        <div className="rounded-2xl border bg-card p-5 overflow-hidden">
          <h2 className="text-base font-semibold text-foreground mb-4">Wachstumsverlauf</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Weight chart */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Gewicht (kg)</p>
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="alter"
                    stroke="var(--muted-foreground)"
                    tick={{ fontSize: 11 }}
                    label={{ value: 'Alter (Monate)', position: 'insideBottom', offset: -2, fontSize: 11, fill: 'var(--muted-foreground)' }}
                    height={36}
                  />
                  <YAxis stroke="var(--muted-foreground)" tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
                    formatter={(val: number) => [`${val} kg`, 'Gewicht']}
                    labelFormatter={(v) => `${v} Monate`}
                  />
                  <Line
                    type="monotone"
                    dataKey="gewicht"
                    stroke="var(--primary)"
                    strokeWidth={2}
                    dot={{ r: 3, fill: 'var(--primary)' }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            {/* Height chart */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Körpergröße (cm)</p>
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="alter"
                    stroke="var(--muted-foreground)"
                    tick={{ fontSize: 11 }}
                    label={{ value: 'Alter (Monate)', position: 'insideBottom', offset: -2, fontSize: 11, fill: 'var(--muted-foreground)' }}
                    height={36}
                  />
                  <YAxis stroke="var(--muted-foreground)" tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
                    formatter={(val: number) => [`${val} cm`, 'Größe']}
                    labelFormatter={(v) => `${v} Monate`}
                  />
                  <Line
                    type="monotone"
                    dataKey="groesse"
                    stroke="hsl(var(--chart-2, 142 71% 45%))"
                    strokeWidth={2}
                    dot={{ r: 3, fill: 'hsl(var(--chart-2, 142 71% 45%))' }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Timeline */}
      <div className="rounded-2xl border bg-card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h2 className="text-base font-semibold text-foreground">Zeitleiste</h2>
          <span className="text-xs text-muted-foreground">{sorted.length} Einträge</span>
        </div>

        {sorted.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <IconBabyCarriage size={48} stroke={1.5} className="text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Noch keine Einträge vorhanden</p>
            <Button size="sm" onClick={() => { setEditRecord(null); setDialogOpen(true); }}>
              <IconPlus size={14} className="mr-1.5" />
              Ersten Eintrag anlegen
            </Button>
          </div>
        ) : (
          <div className="divide-y">
            {sorted.map((entry) => {
              const isExpanded = expandedId === entry.record_id;
              const name = [entry.fields.kind_vorname, entry.fields.kind_nachname].filter(Boolean).join(' ');
              const milestones = entry.fields.meilenstein ?? [];

              return (
                <div key={entry.record_id} className="group">
                  {/* Entry header row */}
                  <div className="flex items-start gap-3 px-5 py-4">
                    {/* Timeline dot */}
                    <div className="mt-1 shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                      <IconCalendar size={15} className="text-primary" />
                    </div>

                    {/* Main content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        {name && (
                          <span className="text-sm font-semibold text-foreground truncate">{name}</span>
                        )}
                        {entry.fields.alter_monate != null && (
                          <Badge variant="secondary" className="text-xs shrink-0">
                            {entry.fields.alter_monate} Monate
                          </Badge>
                        )}
                        {milestones.length > 0 && (
                          <Badge className="text-xs shrink-0 bg-amber-100 text-amber-800 border-amber-200">
                            <IconStar size={10} className="mr-0.5" />
                            {milestones.length} Meilenstein{milestones.length > 1 ? 'e' : ''}
                          </Badge>
                        )}
                      </div>

                      {/* Date + measurements */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {entry.fields.datum && (
                          <span>{formatDate(entry.fields.datum)}</span>
                        )}
                        {entry.fields.gewicht != null && (
                          <span className="flex items-center gap-0.5">
                            <IconWeight size={11} className="shrink-0" />
                            {entry.fields.gewicht} kg
                          </span>
                        )}
                        {entry.fields.koerpergroesse != null && (
                          <span className="flex items-center gap-0.5">
                            <IconRuler size={11} className="shrink-0" />
                            {entry.fields.koerpergroesse} cm
                          </span>
                        )}
                      </div>

                      {/* Milestone pills */}
                      {milestones.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {milestones.map((m) => (
                            <span
                              key={m.key}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-xs text-amber-800"
                            >
                              <span>{MILESTONE_ICONS[m.key] ?? '⭐'}</span>
                              {m.label}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Notes preview / expand */}
                      {entry.fields.notizen && (
                        <button
                          onClick={() => setExpandedId(isExpanded ? null : entry.record_id)}
                          className="flex items-center gap-1 mt-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {isExpanded ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />}
                          {isExpanded ? 'Weniger anzeigen' : 'Notizen anzeigen'}
                        </button>
                      )}

                      {isExpanded && entry.fields.notizen && (
                        <p className="mt-2 text-sm text-foreground/80 leading-relaxed bg-muted/40 rounded-lg px-3 py-2">
                          {entry.fields.notizen}
                        </p>
                      )}

                      {/* Photo */}
                      {isExpanded && entry.fields.foto && (
                        <div className="mt-2">
                          <img
                            src={entry.fields.foto}
                            alt="Foto"
                            className="rounded-lg max-h-48 object-cover border"
                          />
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleEdit(entry)}
                        title="Bearbeiten"
                      >
                        <IconPencil size={15} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => setDeleteTarget(entry)}
                        title="Löschen"
                      >
                        <IconTrash size={15} />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Dialogs */}
      <EntwicklungseintragDialog
        open={dialogOpen}
        onClose={handleDialogClose}
        onSubmit={async (fields) => {
          if (editRecord) {
            await LivingAppsService.updateEntwicklungseintragEntry(editRecord.record_id, fields);
          } else {
            await LivingAppsService.createEntwicklungseintragEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editRecord?.fields}
        enablePhotoScan={AI_PHOTO_SCAN['Entwicklungseintrag']}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Eintrag löschen"
        description={`Eintrag vom ${deleteTarget?.fields.datum ? formatDate(deleteTarget.fields.datum) : '–'} wirklich löschen?`}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

function DashboardError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="w-12 h-12 rounded-2xl bg-destructive/10 flex items-center justify-center">
        <IconAlertCircle size={22} className="text-destructive" />
      </div>
      <div className="text-center">
        <h3 className="font-semibold text-foreground mb-1">Fehler beim Laden</h3>
        <p className="text-sm text-muted-foreground max-w-xs">{error.message}</p>
      </div>
      <Button variant="outline" size="sm" onClick={onRetry}>Erneut versuchen</Button>
    </div>
  );
}
