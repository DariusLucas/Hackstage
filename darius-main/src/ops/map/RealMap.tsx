import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AttributionControl, Map as MlMap, Marker, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent, type MapSourceDataEvent, type ErrorEvent } from "maplibre-gl";
import type { Feature, FeatureCollection } from "geojson";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { FACILITIES, LANDMARKS, LINEUP, MAP_H, MAP_W, STAGES, ZONES, toLngLat, VENUE_BEARING } from "@shared/venue";
import type { FacilityState } from "@shared/types";
import type { IncidentCluster } from "@shared/types";
import { useReducedMotion } from "motion/react";
import { cx } from "../kit/primitives";

const styleUrl = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const heatColor = [token("--color-ok"), token("--color-ok-2"), token("--color-warn"), token("--color-hot"), token("--color-crit")];
const infoColor = token("--color-info");
setWorkerUrl(workerUrl);
const heat = (v: number) => v >= 20 ? heatColor[4] : v >= 14 ? heatColor[3] : v >= 8 ? heatColor[2] : v >= 4 ? heatColor[1] : heatColor[0];
const collection = (features: Feature[]) => ({ type: "FeatureCollection", features }) as FeatureCollection;

export function RealMap({ facilities, selected, onPick, maxWait, clusters = [], festivalMinute = 0, onFailure }: { facilities: FacilityState[]; selected?: string; onPick?: (id: string) => void; maxWait: number; clusters?: IncidentCluster[]; festivalMinute?: number; onFailure?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const lastSelected = useRef("");
  const priorMinute = useRef<number | null>(null);
  const shockwave = useRef<{ slotId: string; startedAt: number } | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const reduce = useReducedMotion();
  const center = useMemo(() => toLngLat(MAP_W / 2, MAP_H / 2), []);
  useEffect(() => { if (failed) onFailure?.(); }, [failed, onFailure]);
  useEffect(() => {
    const previous = priorMinute.current;
    if (previous !== null && festivalMinute > previous) {
      const ended = LINEUP.filter((slot) => slot.end > previous && slot.end <= festivalMinute).sort((a,b) => b.end-a.end)[0];
      if (ended) shockwave.current = { slotId: ended.id, startedAt: performance.now() };
    }
    priorMinute.current = festivalMinute;
  }, [festivalMinute]);

  useEffect(() => {
    if (!host.current || mapRef.current) return;
    let styleLoaded = false;
    let hasTiles = false;
    let baseSources = new Set<string>();
    let driftTimer: number | undefined;
    const map = new MlMap({ container: host.current, style: styleUrl, center, zoom: 14.8, bearing: VENUE_BEARING, pitch: 40, attributionControl: false, maxPitch: 55 });
    const pauseDrift = () => { if (driftTimer !== undefined) window.clearTimeout(driftTimer); };
    const drift = () => {
      if (reduce) return;
      const bearing = map.getBearing() > VENUE_BEARING ? VENUE_BEARING - 3 : VENUE_BEARING + 3;
      map.easeTo({ bearing, duration: 30000 });
      driftTimer = window.setTimeout(drift, 60000);
    };
    map.on("dragstart", pauseDrift);
    map.on("zoomstart", pauseDrift);
    map.on("dragend", () => { driftTimer = window.setTimeout(drift, 12000); });
    map.on("zoomend", () => { driftTimer = window.setTimeout(drift, 12000); });
    mapRef.current = map;
    map.addControl(new AttributionControl({ compact: true }), "bottom-left");
    const timeout = window.setTimeout(() => { if (!styleLoaded || !hasTiles) setFailed(true); }, 4000);
    map.on("sourcedata", (event: MapSourceDataEvent) => { if (event.isSourceLoaded && event.sourceId && baseSources.has(event.sourceId)) hasTiles = true; });
    map.on("error", (event: ErrorEvent) => { if (!styleLoaded && /style|tile|source|fetch|network/i.test(String(event.error?.message))) setFailed(true); });
    map.once("load", () => {
      styleLoaded = true;
      baseSources = new Set(Object.keys(map.getStyle().sources ?? {}));
      setReady(true);
      const styleLayers = map.getStyle().layers ?? [];
      for (const layer of styleLayers) {
        const id = layer.id.toLowerCase();
        try {
          if (id.includes("poi")) map.setLayoutProperty(layer.id, "visibility", "none");
          if (layer.type === "symbol") map.setPaintProperty(layer.id, "text-color", token("--color-muted"));
          if (layer.type === "line" && /(road|transport|street)/.test(id)) map.setPaintProperty(layer.id, "line-color", token("--color-line-strong"));
          if (layer.type === "fill" && /(water)/.test(id)) map.setPaintProperty(layer.id, "fill-color", token("--color-navy-2"));
          if (layer.type === "fill" && /(land|park|grass)/.test(id)) map.setPaintProperty(layer.id, "fill-color", token("--color-bg-deep"));
        } catch { /* Some style layers do not support the matching paint property. */ }
      }
      map.addSource("pulse-heat", { type: "geojson", data: collection([]) });
      map.addLayer({ id: "pulse-heatmap", type: "heatmap", source: "pulse-heat", paint: { "heatmap-weight": ["interpolate", ["linear"], ["get", "wait"], 0, 0, 20, 1], "heatmap-intensity": 1.1, "heatmap-radius": 42, "heatmap-opacity": 0.6, "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,255,0,0)", 0.25, heatColor[0], 0.5, heatColor[2], 0.75, heatColor[3], 1, heatColor[4]] } });
      map.addSource("pulse-nodes", { type: "geojson", data: collection([]) });
      map.addLayer({ id: "pulse-nodes-circle", type: "circle", source: "pulse-nodes", paint: { "circle-radius": ["interpolate", ["linear"], ["get", "queue"], 0, 7, 300, 22], "circle-color": ["get", "color"], "circle-stroke-color": ["case", ["==", ["get", "selected"], true], heatColor[0], token("--color-bg-deep")], "circle-stroke-width": ["case", ["==", ["get", "selected"], true], 4, 2], "circle-opacity": 0.92 } });
      map.addLayer({ id: "pulse-nodes-label", type: "symbol", source: "pulse-nodes", layout: { "text-field": ["get", "label"], "text-size": 11, "text-offset": [0, 1.5], "text-anchor": "top" }, paint: { "text-color": token("--color-ink-2"), "text-halo-color": token("--color-bg-deep"), "text-halo-width": 2 } });
      const corners = [[0, 0], [MAP_W, 0], [MAP_W, MAP_H], [0, MAP_H], [0, 0]].map(([x, y]) => toLngLat(x, y));
      map.addSource("pulse-footprint", { type: "geojson", data: collection([{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [corners] } }]) });
      map.addLayer({ id: "pulse-footprint-fill", type: "fill", source: "pulse-footprint", paint: { "fill-color": heatColor[0], "fill-opacity": 0.04 } });
      map.addLayer({ id: "pulse-footprint-line", type: "line", source: "pulse-footprint", paint: { "line-color": heatColor[0], "line-width": 1.2, "line-dasharray": [2, 2], "line-opacity": 0.8 } });
      const zoneFeatures = ZONES.map((zone) => { const { x, y, w, h } = zone.rect; const ring = [[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(([px,py]) => toLngLat(px,py)); return { type: "Feature", properties: { id: zone.id }, geometry: { type: "Polygon", coordinates: [ring] } } as Feature; });
      map.addSource("pulse-zones", { type: "geojson", data: collection(zoneFeatures) });
      map.addLayer({ id: "pulse-zone-outline", type: "line", source: "pulse-zones", paint: { "line-color": token("--color-line-strong"), "line-width": 1, "line-dasharray": [2, 3] } });
      for (const stage of STAGES) markers.current.push(new Marker({ element: markerElement(stage.name, true) }).setLngLat(toLngLat(stage.x, stage.y)).addTo(map));
      for (const landmark of LANDMARKS) markers.current.push(new Marker({ element: markerElement(landmark.label.ro, false) }).setLngLat(toLngLat(landmark.x, landmark.y)).addTo(map));
      map.on("click", "pulse-nodes-circle", (event: MapLayerMouseEvent) => { const id = event.features?.[0]?.properties?.id; if (typeof id === "string") onPick?.(id); });
      map.on("mouseenter", "pulse-nodes-circle", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "pulse-nodes-circle", () => { map.getCanvas().style.cursor = ""; });
      map.fitBounds([toLngLat(MAP_W, 0), toLngLat(0, MAP_H)], { padding: { top: 60, right: 190, bottom: 85, left: 50 }, duration: 0, maxZoom: 16.3, bearing: VENUE_BEARING, pitch: 40 });
      driftTimer = window.setTimeout(drift, 60000);
    });
    return () => { clearTimeout(timeout); pauseDrift(); markers.current.forEach((marker) => marker.remove()); markers.current = []; map.remove(); mapRef.current = null; };
  }, [center, onPick, reduce]);

  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current;
    const source = map?.getSource("pulse-nodes") as GeoJSONSource | undefined;
    const heatSource = map?.getSource("pulse-heat") as GeoJSONSource | undefined;
    if (!source || !heatSource) return;
    const points = facilities.flatMap((f) => {
      const meta = FACILITIES.find((entry) => entry.id === f.id);
      return meta ? [{ type: "Feature", geometry: { type: "Point", coordinates: toLngLat(meta.x, meta.y) }, properties: { id: f.id, queue: f.queue, wait: f.waitMin, color: heat(f.waitMin), label: meta.short, selected: f.id === selected } } as Feature] : [];
    });
    source.setData(collection(points));
    heatSource.setData(collection(points.filter((feature) => Number(feature.properties?.wait) > 2)));
    if (selected && selected !== lastSelected.current) {
      const feature = points.find((point) => point.properties?.id === selected);
      const coords = feature?.geometry.type === "Point" ? feature.geometry.coordinates as [number, number] : null;
      if (coords) { lastSelected.current = selected; map?.flyTo({ center: coords, zoom: 15.4, bearing: VENUE_BEARING, pitch: 40, duration: 1200, essential: true }); }
    } else if (!selected) lastSelected.current = "";
  }, [facilities, ready, selected]);

  const recentre = useCallback(() => mapRef.current?.flyTo({ center, zoom: 14.8, bearing: VENUE_BEARING, pitch: 40, duration: 1200 }), [center]);

  useEffect(() => {
    const map = mapRef.current;
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!map || !element || !context || !ready || reduce) return;
    let raf = 0;
    let start = performance.now();
    const resize = () => { const rect = element.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; element.width = rect.width * dpr; element.height = rect.height * dpr; context.setTransform(dpr, 0, 0, dpr, 0, 0); };
    resize(); map.on("resize", resize); map.on("move", resize);
    const draw = (now: number) => {
      const rect = element.getBoundingClientRect(); context.clearRect(0, 0, rect.width, rect.height);
      const phase = ((now - start) % 3200) / 3200;
      const origin = map.project(toLngLat(500, 545));
      context.strokeStyle = maxWait > 15 ? token("--color-crit") : token("--color-neon");
      const shock = shockwave.current;
      const shockSlot = shock && LINEUP.find((slot) => slot.id === shock.slotId);
      const shockStage = shockSlot && STAGES.find((stage) => stage.id === shockSlot.stageId);
      if (shock && shockStage) for (let ring = 0; ring < 2; ring++) {
        const progress = Math.max(0, Math.min(1, (now - shock.startedAt - ring * 320) / 1600));
        const point = map.project(toLngLat(shockStage.x, shockStage.y));
        const edge = map.project(toLngLat(Math.min(MAP_W, shockStage.x + 260), shockStage.y));
        const radius = Math.max(1, Math.hypot(edge.x-point.x,edge.y-point.y) * progress);
        context.beginPath(); context.arc(point.x, point.y, radius, 0, Math.PI * 2); context.globalAlpha = 1 - progress; context.lineWidth = 1.5; context.stroke();
      }
      context.globalAlpha = 0.72;
      for (const facility of facilities) {
        const meta = FACILITIES.find((entry) => entry.id === facility.id); if (!meta) continue;
        const target = map.project(toLngLat(meta.x, meta.y));
        if (facility.status !== "ok") { const radius = 10 + (phase * 28); context.beginPath(); context.arc(target.x, target.y, radius, 0, Math.PI * 2); context.globalAlpha = 1 - phase; context.strokeStyle = heat(facility.waitMin); context.lineWidth = 1.5; context.stroke(); context.globalAlpha = .72; }
        for (let i = 0; i < 3; i++) { const p = (phase + i / 3) % 1; const t = p; const x = (1-t)*(1-t)*origin.x + 2*(1-t)*t*((origin.x+target.x)/2) + t*t*target.x; const y = (1-t)*(1-t)*origin.y + 2*(1-t)*t*(Math.min(origin.y,target.y)-28) + t*t*target.y; context.beginPath(); context.arc(x, y, 2, 0, Math.PI*2); context.fillStyle = heat(facility.waitMin); context.fill(); }
      }
      for (const cluster of clusters.filter((item) => item.status === "assigned")) for (const share of cluster.fix.redirect?.shares ?? []) {
        const fromMeta = FACILITIES.find((entry) => entry.id === cluster.facilityId);
        const toMeta = FACILITIES.find((entry) => entry.id === share.facilityId);
        if (!fromMeta || !toMeta || share.facilityId === cluster.facilityId) continue;
        const from = map.project(toLngLat(fromMeta.x, fromMeta.y)); const to = map.project(toLngLat(toMeta.x, toMeta.y));
        context.beginPath(); context.setLineDash([5, 5]); context.lineDashOffset = -phase * 24; context.strokeStyle = infoColor; context.lineWidth = Math.max(1, share.share * 4); context.moveTo(from.x, from.y); context.lineTo(to.x, to.y); context.stroke(); context.setLineDash([]);
      }
      context.globalAlpha = 1; raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); map.off("resize", resize); map.off("move", resize); };
  }, [clusters, facilities, maxWait, ready, reduce]);

  return <div className="absolute inset-0 h-full w-full overflow-hidden rounded-md bg-bg-deep"><div ref={host} className="absolute inset-0 h-full w-full"/><canvas ref={canvas} className="pointer-events-none absolute inset-0 h-full w-full"/><button onClick={recentre} className="absolute bottom-10 left-3 z-10 rounded-md border border-line-strong bg-bg/80 px-2.5 py-1 font-mono text-[10.5px] text-ink-2 backdrop-blur-sm hover:text-ink">recentrează</button>{failed && <div className="absolute inset-0 z-20 flex items-center justify-center bg-bg/70 text-sm text-muted">Hărțile CARTO nu sunt disponibile.</div>}</div>;
}

function markerElement(text: string, stage: boolean) {
  const element = document.createElement("div");
  // Map-native labels (text with a dark halo), not UI chips: stages read as places, landmarks stay quiet.
  element.className = cx("pointer-events-none whitespace-nowrap font-sans leading-none", stage ? "text-[11px] font-bold uppercase tracking-[.06em] text-ink" : "text-[10.5px] font-medium text-muted");
  element.style.textShadow = "0 0 3px #05070a, 0 0 3px #05070a, 0 0 6px #05070a";
  if (stage) {
    const mark = document.createElement("span");
    mark.className = "mr-1.5 inline-block h-[7px] w-[7px] translate-y-[-1px] bg-neon align-middle";
    element.appendChild(mark);
  }
  element.appendChild(document.createTextNode(text));
  return element;
}
