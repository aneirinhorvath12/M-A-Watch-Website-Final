"use client";

import { useMemo, useState } from "react";
import type { University } from "@/lib/universities";
import { WORLD_DOTS, projectToWorldDots } from "./world-dots";

/** Campuses closer than this (in map units) share one marker, e.g. London and Oxford. */
const CLUSTER_DISTANCE = 24;
/** Labels for markers right of this point sit on the marker's left. */
const LABEL_FLIP_X = WORLD_DOTS.width * 0.76;

type Marker = {
  key: string;
  x: number;
  y: number;
  ids: string[];
  label: string;
};

function buildMarkers(universities: readonly University[]): Marker[] {
  const markers: { points: [number, number][]; members: University[] }[] = [];
  for (const university of universities) {
    const point = projectToWorldDots(university.longitude, university.latitude);
    const near = markers.find(({ points }) =>
      points.some(([x, y]) => Math.hypot(x - point[0], y - point[1]) < CLUSTER_DISTANCE),
    );
    if (near) {
      near.points.push(point);
      near.members.push(university);
    } else {
      markers.push({ points: [point], members: [university] });
    }
  }
  return markers.map(({ points, members }) => ({
    key: members.map((member) => member.id).join("-"),
    x: points.reduce((sum, [x]) => sum + x, 0) / points.length,
    y: points.reduce((sum, [, y]) => sum + y, 0) / points.length,
    ids: members.map((member) => member.id),
    label: members.map((member) => member.shortName).join(" · "),
  }));
}

export function UniversityMap({ universities }: { universities: readonly University[] }) {
  const [active, setActive] = useState<string | null>(null);
  const ordered = useMemo(
    () => [...universities].sort((a, b) => a.longitude - b.longitude),
    [universities],
  );
  const markers = useMemo(() => buildMarkers(ordered), [ordered]);

  return (
    <div className="uni-map">
      <div className="uni-map__figure">
        <svg
          aria-hidden="true"
          className="uni-map__svg"
          focusable="false"
          viewBox={`0 0 ${WORLD_DOTS.width} ${WORLD_DOTS.height}`}
        >
          <path
            className="uni-map__land"
            d={WORLD_DOTS.path}
            strokeWidth={WORLD_DOTS.step * 0.42}
          />
          {markers.map((marker) => {
            const isActive = active !== null && marker.ids.includes(active);
            const flip = marker.x > LABEL_FLIP_X;
            return (
              <g
                className="uni-map__marker"
                data-active={isActive ? "true" : undefined}
                data-dimmed={active !== null && !isActive ? "true" : undefined}
                key={marker.key}
                transform={`translate(${marker.x.toFixed(1)} ${marker.y.toFixed(1)})`}
              >
                <circle className="uni-map__pulse" r="16" />
                <circle className="uni-map__halo" r="9" />
                <circle className="uni-map__dot" r="5" />
                <text
                  className="uni-map__label"
                  dy="0.35em"
                  textAnchor={flip ? "end" : "start"}
                  x={flip ? -18 : 18}
                >
                  {marker.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <ol className="uni-map__list">
        {ordered.map((university) => (
          <li
            className="uni-map__item"
            data-active={active === university.id ? "true" : undefined}
            key={university.id}
            onMouseEnter={() => setActive(university.id)}
            onMouseLeave={() => setActive(null)}
          >
            <span aria-hidden="true" className="uni-map__item-dot" />
            <span className="uni-map__item-text">
              <strong>{university.name}</strong>
              <span>
                {university.city === university.country
                  ? university.country
                  : `${university.city}, ${university.country}`}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
