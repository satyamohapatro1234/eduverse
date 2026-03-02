/**
 * MolstarViewer — P3-07
 * 3D molecular structure viewer for Chemistry and Biology chapters.
 *
 * Uses the Mol* (MolStar) online viewer via iframe embed.
 * Director can pass a PDB ID (e.g. "1BNA") or a molecule name to look up.
 * Falls back to a "draw molecule" instructions card if no structure is specified.
 */
import { useState, useEffect } from 'react'

// ── Common molecules for NCERT Chemistry chapters ─────────────────────────────
// Large biomolecules → PDB IDs (for RCSB 3D viewer)
const NCERT_PDB: Record<string, string> = {
  glucose:         '2GLS',
  haemoglobin:     '1GZX',
  hemoglobin:      '1GZX',
  dna:             '1BNA',
  'double helix':  '1BNA',
  caffeine:        '1ANE',
  cholesterol:     '1N83',
  insulin:         '2HIU',
  atp:             '1RV9',
  'amino acid':    '1AEW',
  protein:         '1CRN',
  enzyme:          '1YPI',
  chlorophyll:     '1RWT',
  cellulose:       '3PL6',
  starch:          '1BFN',
}

// Small/simple molecules → SMILES (for MolView 3D balls-and-sticks)
const NCERT_SMILES: Record<string, string> = {
  water:             'O',
  h2o:               'O',
  methane:           'C',
  ch4:               'C',
  ethanol:           'CCO',
  alcohol:           'CCO',
  ammonia:           'N',
  nh3:               'N',
  'carbon dioxide':  'O=C=O',
  co2:               'O=C=O',
  oxygen:            'O=O',
  o2:                'O=O',
  nitrogen:          'N#N',
  n2:                'N#N',
  hydrogen:          '[H][H]',
  h2:                '[H][H]',
  ozone:             '[O-][O+]=O',
  o3:                '[O-][O+]=O',
  'hydrochloric acid': 'Cl',
  hcl:               'Cl',
  'sulfuric acid':   'OS(=O)(=O)O',
  h2so4:             'OS(=O)(=O)O',
  'acetic acid':     'CC(=O)O',
  vinegar:           'CC(=O)O',
  nacl:              '[Na+].[Cl-]',
  'sodium chloride': '[Na+].[Cl-]',
  salt:              '[Na+].[Cl-]',
  'calcium carbonate': '[Ca+2].[O-]C([O-])=O',
  caco3:             '[Ca+2].[O-]C([O-])=O',
  ethane:            'CC',
  propane:           'CCC',
  butane:            'CCCC',
  benzene:           'c1ccccc1',
  ethylene:          'C=C',
  acetylene:         'C#C',
}

// PDB ID viewer URL
function getMolstarUrl(pdbId: string): string {
  return `https://www.rcsb.org/3d-view/${pdbId.toUpperCase()}`
}

export interface MolstarViewerProps {
  /** Molecule name (e.g. "glucose", "DNA", "haemoglobin") */
  molecule?: string
  /** Direct PDB ID override (e.g. "1BNA") */
  pdbId?:    string
  width?:    string | number
  height?:   string | number
}

export function MolstarViewer({
  molecule,
  pdbId,
  width  = '100%',
  height = '100%',
}: MolstarViewerProps) {
  const [sourceUrl, setSourceUrl] = useState<string | null>(null)
  const [label, setLabel]         = useState('3D Molecule Viewer')

  useEffect(() => {
    if (pdbId) {
      setSourceUrl(getMolstarUrl(pdbId))
      setLabel(`PDB: ${pdbId.toUpperCase()}`)
      return
    }

    if (molecule) {
      const lower = molecule.toLowerCase().trim()

      // 1. Check SMILES map first (simple molecules — best 3D rendering)
      const knownSmiles = Object.entries(NCERT_SMILES).find(
        ([key]) => lower.includes(key)
      )
      if (knownSmiles) {
        setSourceUrl(`https://embed.molview.org/v1/?mode=balls&smiles=${encodeURIComponent(knownSmiles[1])}`)
        setLabel(molecule)
        return
      }

      // 2. Check PDB map (large biomolecules)
      const knownPdb = Object.entries(NCERT_PDB).find(
        ([key]) => lower.includes(key)
      )
      if (knownPdb) {
        setSourceUrl(getMolstarUrl(knownPdb[1]))
        setLabel(molecule)
        return
      }

      // 3. Fallback: try MolView search by name
      setSourceUrl(`https://embed.molview.org/v1/?mode=balls&q=${encodeURIComponent(molecule)}`)
      setLabel(molecule)
      return
    }

    // No molecule specified — show periodic table iframe as placeholder
    setSourceUrl('https://ptable.com/#Properties')
    setLabel('Interactive Periodic Table')
  }, [molecule, pdbId])

  return (
    <div style={{ width, height, display: 'flex', flexDirection: 'column', background: '#0A0A0F' }}>
      {/* Header bar */}
      <div style={{
        padding:      '6px 12px',
        background:   '#12121A',
        borderBottom: '1px solid #2A2A40',
        display:      'flex',
        alignItems:   'center',
        gap:          8,
        flexShrink:   0,
      }}>
        <span style={{ fontSize: 16 }}>🧬</span>
        <span style={{ fontSize: 12, color: '#C0C0E0', fontWeight: 600 }}>{label}</span>
        {(molecule || pdbId) && (
          <a
            href={sourceUrl ?? '#'}
            target="_blank"
            rel="noreferrer"
            style={{ fontSize: 11, color: '#6C63FF', marginLeft: 'auto' }}
          >
            Open in full page ↗
          </a>
        )}
      </div>

      {/* Viewer iframe */}
      {sourceUrl ? (
        <iframe
          src={sourceUrl}
          title={`3D molecule viewer: ${label}`}
          style={{
            flex:        1,
            border:      'none',
            background:  '#0A0A0F',
            width:       '100%',
            minHeight:   0,
          }}
          sandbox="allow-scripts allow-same-origin allow-forms"
          loading="lazy"
        />
      ) : (
        <Placeholder />
      )}
    </div>
  )
}

// ── Placeholder ───────────────────────────────────────────────────────────────
function Placeholder() {
  return (
    <div style={{
      flex:           1,
      display:        'flex',
      flexDirection:  'column',
      alignItems:     'center',
      justifyContent: 'center',
      gap:            12,
      color:          '#404060',
    }}>
      <span style={{ fontSize: 40 }}>🧬</span>
      <p style={{ fontSize: 13, margin: 0 }}>
        3D molecule will appear when a chemistry concept is active
      </p>
      <p style={{ fontSize: 11, color: '#303050', margin: 0 }}>
        Supports: proteins, DNA, organic molecules, crystal structures
      </p>
    </div>
  )
}
