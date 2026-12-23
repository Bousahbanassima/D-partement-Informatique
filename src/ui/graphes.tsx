'use client';
import { useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { libelle } from '@/partage/libelles';
import { date, nombre, type Donnee } from './api';
import { Bloc, Bouton, Table, Vide } from './base';

/** Ordre fixe, contrôlé pour le daltonisme et le contraste : une série garde sa couleur quel que soit le filtre. */
const COULEURS = ['#1F5FA8', '#C77700', '#7A4FBF'];
type Serie = [cle: string, titre: string];
/** Barres (empilées s'il y a plusieurs séries), avec un tableau équivalent toujours accessible. */
export function Graphe({ titre, lignes, axe, series, couche, unite = '', export: exp, note }: { titre: string; lignes: Donnee[]; axe: Serie; series: Serie[]; couche?: boolean; unite?: string; export?: ReactNode; note?: string }) {
  const [tableau, setTableau] = useState(false);
  const nom = (v: unknown) => { const t = String(v ?? ''); return /^\d{4}-\d\d-\d\d$/.test(t) ? date(t) : libelle(t); };
  const donnees = lignes.map((l) => ({ ...l, ...Object.fromEntries(series.map(([k]) => [k, Number(l[k] ?? 0)])), __axe: nom(l[axe[0]]) }));
  const court = (t: string) => (couche ? (t.length > 24 ? t.slice(0, 23) + '…' : t) : /^\d\d\/\d\d\/\d{4}$/.test(t) ? t.slice(0, 5) : t);
  const commun = { tick: { fill: '#55647a', fontSize: 12.5 }, tickLine: false, axisLine: { stroke: '#d6dde7' } };
  const h = couche ? Math.max(donnees.length * 30 + 45, 130) : 250;
  return (
    <Bloc titre={titre} serre={tableau} actions={<>{lignes.length > 0 && <Bouton petit ton="discret" aria-pressed={tableau} onClick={() => setTableau(!tableau)}>{tableau ? 'Voir le graphique' : 'Voir le tableau'}</Bouton>}{exp}</>}>
      {!lignes.length ? <Vide>Aucune donnée sur cette période.</Vide> : tableau ? <Table vide="" lignes={lignes} colonnes={[[axe[1], (l) => nom(l[axe[0]])], ...series.map(([k, t]) => [t + (unite ? ` (${unite})` : ''), (l: Donnee) => nombre(l[k]), 'nombre'] as [string, (l: Donnee) => ReactNode, 'nombre'])]} /> : (
        <>
          <div role="img" aria-label={`${titre}. Le tableau équivalent est accessible par le bouton « Voir le tableau ».`} style={{ height: h }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={donnees} layout={couche ? 'vertical' : 'horizontal'} margin={{ left: 0, right: 12, top: 6, bottom: 0 }} barCategoryGap="28%">
                <CartesianGrid stroke="#e6ebf1" vertical={!!couche} horizontal={!couche} />
                {couche ? <><XAxis type="number" allowDecimals={false} {...commun} /><YAxis type="category" dataKey="__axe" width={150} tickFormatter={court} {...commun} /></> : <><XAxis dataKey="__axe" tickFormatter={court} {...commun} /><YAxis allowDecimals={false} width={34} {...commun} axisLine={false} /></>}
                <Tooltip cursor={{ fill: '#eef2f7' }} formatter={(v) => `${nombre(v)}${unite ? ` ${unite}` : ''}`} contentStyle={{ border: '1px solid #d6dde7', borderRadius: 4, color: '#1a2735', fontSize: 13.5 }} itemStyle={{ color: '#1a2735' }} />
                {series.length > 1 && <Legend itemSorter={null} iconType="square" iconSize={11} formatter={(t) => <span className="text-encre">{t}</span>} />}
                {series.map(([k, t], i) => <Bar key={k} dataKey={k} name={t} fill={COULEURS[i]} stackId={series.length > 1 ? 'a' : undefined} maxBarSize={couche ? 16 : 34} stroke="#fff" strokeWidth={series.length > 1 ? 1.5 : 0} radius={series.length === 1 ? (couche ? [0, 3, 3, 0] : [3, 3, 0, 0]) : 0} isAnimationActive={false} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
          {note && <p className="mt-2 text-[0.9rem] text-gris">{note}</p>}
        </>
      )}
    </Bloc>
  );
}
