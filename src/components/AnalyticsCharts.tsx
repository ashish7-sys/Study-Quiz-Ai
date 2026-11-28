import React, { useState } from 'react';
import type { TopicAttemptBreakdown } from '../types';

interface TopicPerformanceBarChartProps {
  data: TopicAttemptBreakdown[];
}

export function TopicPerformanceBarChart({ data }: TopicPerformanceBarChartProps) {
  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
        No topic data available for this test.
      </p>
    );
  }

  const maxCount = Math.max(
    2,
    ...data.map((d) => Math.max(d.correct, d.wrong, d.skipped))
  );
  const chartHeight = 190;
  const chartTop = 20;
  const chartBottom = 46;
  const plotHeight = chartHeight - chartTop - chartBottom;
  const groupWidth = Math.max(96, Math.min(148, 620 / Math.max(1, data.length)));
  const svgWidth = Math.max(360, data.length * groupWidth + 56);

  const yTicks = [0, Math.ceil(maxCount / 2), maxCount];

  return (
    <div className="w-full overflow-x-auto">
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
          Correct
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-red-500" />
          Wrong
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
          Skipped
        </span>
      </div>

      <svg
        viewBox={`0 0 ${svgWidth} ${chartHeight}`}
        role="img"
        aria-label="Topic-wise Correct vs Wrong answers bar chart"
        className="h-52 w-full min-w-[340px]"
      >
        {/* Horizontal Gridlines & Y-Axis */}
        {yTicks.map((tick) => {
          const y = chartTop + plotHeight - (tick / maxCount) * plotHeight;
          return (
            <g key={`ytick-${tick}`}>
              <line
                x1={34}
                y1={y}
                x2={svgWidth - 12}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray={tick === 0 ? undefined : '3 3'}
              />
              <text
                x={26}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Grouped Bars */}
        {data.map((item, idx) => {
          const groupX = 44 + idx * groupWidth;
          const barW = 18;
          const gap = 5;
          const centerStart = groupX + (groupWidth - (barW * 3 + gap * 2)) / 2;

          const hCorrect = (item.correct / maxCount) * plotHeight;
          const hWrong = (item.wrong / maxCount) * plotHeight;
          const hSkipped = (item.skipped / maxCount) * plotHeight;

          const baseLine = chartTop + plotHeight;
          const truncatedLabel =
            item.topic.length > 15 ? `${item.topic.slice(0, 14)}…` : item.topic;

          return (
            <g key={`${item.topic}-${idx}`}>
              {/* Correct bar */}
              <rect
                x={centerStart}
                y={baseLine - hCorrect}
                width={barW}
                height={Math.max(item.correct > 0 ? 4 : 0, hCorrect)}
                rx={3}
                className="fill-emerald-600 dark:fill-emerald-500"
              />
              {item.correct > 0 && (
                <text
                  x={centerStart + barW / 2}
                  y={baseLine - hCorrect - 4}
                  textAnchor="middle"
                  className="fill-emerald-700 font-mono text-[10px] font-semibold dark:fill-emerald-400"
                >
                  {item.correct}
                </text>
              )}

              {/* Wrong bar */}
              <rect
                x={centerStart + barW + gap}
                y={baseLine - hWrong}
                width={barW}
                height={Math.max(item.wrong > 0 ? 4 : 0, hWrong)}
                rx={3}
                className="fill-red-500 dark:fill-red-500"
              />
              {item.wrong > 0 && (
                <text
                  x={centerStart + barW + gap + barW / 2}
                  y={baseLine - hWrong - 4}
                  textAnchor="middle"
                  className="fill-red-600 font-mono text-[10px] font-semibold dark:fill-red-400"
                >
                  {item.wrong}
                </text>
              )}

              {/* Skipped bar */}
              <rect
                x={centerStart + (barW + gap) * 2}
                y={baseLine - hSkipped}
                width={barW}
                height={Math.max(item.skipped > 0 ? 4 : 0, hSkipped)}
                rx={3}
                className="fill-slate-300 dark:fill-slate-600"
              />
              {item.skipped > 0 && (
                <text
                  x={centerStart + (barW + gap) * 2 + barW / 2}
                  y={baseLine - hSkipped - 4}
                  textAnchor="middle"
                  className="fill-slate-500 font-mono text-[10px] font-semibold dark:fill-slate-400"
                >
                  {item.skipped}
                </text>
              )}

              {/* Topic X-Axis Label */}
              <text
                x={groupX + groupWidth / 2}
                y={baseLine + 18}
                textAnchor="middle"
                className="fill-slate-600 text-[11px] font-medium dark:fill-slate-300"
              >
                {truncatedLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface TrendPoint {
  label: string;
  quizTitle: string;
  scorePercent: number;
  accuracyPercent: number;
  completedAt: string;
}

interface PerformanceTrendChartProps {
  points: TrendPoint[];
}

export function PerformanceTrendChart({ points }: PerformanceTrendChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
        Complete at least one quiz to track your score and accuracy progress over time.
      </div>
    );
  }

  const width = 640;
  const height = 210;
  const padLeft = 42;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getX = (idx: number) => {
    if (points.length === 1) return padLeft + plotW / 2;
    return padLeft + (idx / (points.length - 1)) * plotW;
  };
  const getY = (val: number) => padTop + plotH - (Math.min(100, Math.max(0, val)) / 100) * plotH;

  const scorePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.scorePercent).toFixed(1)}`)
    .join(' ');
  const accPath = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.accuracyPercent).toFixed(1)}`
    )
    .join(' ');

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : points[points.length - 1];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
            Score %
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            Accuracy %
          </span>
        </div>

        {activePoint && (
          <div className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
            <span className="font-sans font-medium text-slate-900 dark:text-slate-100">
              {activePoint.quizTitle.slice(0, 32)}
              {activePoint.quizTitle.length > 32 ? '…' : ''}
            </span>
            <span className="mx-1.5 text-slate-400">·</span>
            <span className="text-blue-600 dark:text-blue-400">
              Score {activePoint.scorePercent}%
            </span>
            <span className="mx-1.5 text-slate-400">·</span>
            <span className="text-emerald-600 dark:text-emerald-400">
              Acc {activePoint.accuracyPercent}%
            </span>
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Performance trend line chart showing score and accuracy over recent quizzes"
        className="h-52 w-full"
      >
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = getY(tick);
          return (
            <g key={`trend-y-${tick}`}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray={tick === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {points.length > 1 && (
          <>
            <path
              d={accPath}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeDasharray="4 3"
              className="text-emerald-600 dark:text-emerald-400"
            />
            <path
              d={scorePath}
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              className="text-blue-600 dark:text-blue-400"
            />
          </>
        )}

        {points.map((pt, idx) => {
          const x = getX(idx);
          const yScore = getY(pt.scorePercent);
          const yAcc = getY(pt.accuracyPercent);
          const isFocused = hoveredIdx === idx;
          return (
            <g
              key={`pt-${idx}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <circle
                cx={x}
                cy={yAcc}
                r={isFocused ? 5 : 3.5}
                className="fill-emerald-600 stroke-white stroke-2 dark:fill-emerald-400 dark:stroke-slate-900"
              />
              <circle
                cx={x}
                cy={yScore}
                r={isFocused ? 6 : 4.5}
                className="fill-blue-600 stroke-white stroke-2 dark:fill-blue-400 dark:stroke-slate-900"
              />
              <text
                x={x}
                y={height - 12}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[10px] dark:fill-slate-400"
              >
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
