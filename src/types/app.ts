// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export interface Entwicklungseintrag {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    datum?: string; // Format: YYYY-MM-DD oder ISO String
    alter_monate?: number;
    gewicht?: number;
    koerpergroesse?: number;
    meilenstein?: LookupValue[];
    notizen?: string;
    foto?: string;
    kind_nachname?: string;
    kind_vorname?: string;
  };
}

export const APP_IDS = {
  ENTWICKLUNGSEINTRAG: '69c3b4c14813eaebff48cee7',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  entwicklungseintrag: {
    meilenstein: [{ key: "erster_schritt", label: "Erster Schritt" }, { key: "erstes_laecheln", label: "Erstes Lächeln" }, { key: "erstes_sitzen", label: "Erstes Sitzen" }, { key: "erstes_krabbeln", label: "Erstes Krabbeln" }, { key: "erstes_stehen", label: "Erstes Stehen" }, { key: "erstes_greifen", label: "Erstes Greifen" }, { key: "durchschlafen", label: "Durchschlafen" }, { key: "sonstiger_meilenstein", label: "Sonstiger Meilenstein" }, { key: "erster_zahn", label: "Erster Zahn" }, { key: "erstes_wort", label: "Erstes Wort" }],
  },
};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'entwicklungseintrag': {
    'datum': 'date/date',
    'alter_monate': 'number',
    'gewicht': 'number',
    'koerpergroesse': 'number',
    'meilenstein': 'multiplelookup/checkbox',
    'notizen': 'string/textarea',
    'foto': 'file',
    'kind_nachname': 'string/text',
    'kind_vorname': 'string/text',
  },
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateEntwicklungseintrag = StripLookup<Entwicklungseintrag['fields']>;