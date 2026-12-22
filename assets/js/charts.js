/*************************************************************************
 * BillOps360 - charts.js
 * -----------------------------------------------------------------------
 * Chart.js ko sirf tab load karte hain jab chart actually chahiye.
 * Net na ho (ya CDN block ho) to chart ki jagah ek saaf table dikha dete
 * hain - page kabhi khali nahi rehta.
 *************************************************************************/

import { el, clear, money } from './core.js';
import { t as tr } from './i18n.js';

const CDN = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js';

let loading = null;

function loadChartJs() {
  if (window.Chart) return Promise.resolve(window.Chart);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CDN;
    script.async = true;
    script.onload = () => resolve(window.Chart || null);
    script.onerror = () => reject(new Error(tr('Could not load the chart library')));
    document.head.appendChild(script);
    setTimeout(() => reject(new Error('Chart library time out')), 12000);
  }).catch((err) => { loading = null; throw err; });
  return loading;
}

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function palette() {
  return [
    cssVar('--brand-500', '#1b8f5f'),
    cssVar('--amber-500', '#d97706'),
    cssVar('--blue-600', '#1d4ed8'),
    cssVar('--violet-500', '#6d4aff'),
    cssVar('--red-500', '#c0392b'),
    cssVar('--ink-400', '#8a9a92')
  ];
}

function fallbackTable(labels, values, formatter) {
  const total = values.reduce((a, b) => a + (Number(b) || 0), 0);
  return el('div', { class: 'table-wrap' }, [
    el('table', { class: 'table' }, [
      el('tbody', {}, labels.map((label, i) => el('tr', {}, [
        el('td', { text: String(label) }),
        el('td', { class: 'ta-r', text: formatter(values[i]) }),
        el('td', { class: 'ta-r faint',
                   text: total ? Math.round((Number(values[i]) || 0) * 100 / total) + '%' : '' })
      ])))
    ])
  ]);
}

/**
 * Chart banata hai. Fail hone par table dikhata hai.
 * cleanup function return karta hai taaki view badalne par chart destroy ho.
 */
export async function drawChart(box, { type, labels, datasets, formatter = money,
                                       stacked = false, legend = true }) {
  clear(box);
  const canvas = el('canvas');
  box.appendChild(canvas);

  let Chart;
  try {
    Chart = await loadChartJs();
    if (!Chart) throw new Error('Chart not available');
  } catch (err) {
    const first = datasets && datasets[0] ? datasets[0].data : [];
    clear(box).appendChild(fallbackTable(labels || [], first, formatter));
    return () => {};
  }

  const colors = palette();
  const grid = cssVar('--border', '#dbe3df');
  const text = cssVar('--text-soft', '#5d7268');

  const chart = new Chart(canvas.getContext('2d'), {
    type,
    data: {
      labels,
      datasets: datasets.map((d, i) => Object.assign({
        backgroundColor: type === 'line'
          ? colors[i % colors.length] + '22'
          : (Array.isArray(d.data) && type !== 'bar' && type !== 'line'
              ? colors.slice(0, d.data.length)
              : colors[i % colors.length]),
        borderColor: colors[i % colors.length],
        borderWidth: type === 'line' ? 2 : 0,
        tension: 0.32,
        fill: type === 'line',
        pointRadius: 2.5,
        borderRadius: type === 'bar' ? 5 : 0
      }, d))
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        legend: {
          display: legend && (datasets.length > 1 || type === 'doughnut' || type === 'pie'),
          labels: { color: text, boxWidth: 11, boxHeight: 11, usePointStyle: true,
                    font: { size: 12 } }
        },
        tooltip: {
          callbacks: {
            label: (item) => {
              const value = item.parsed && item.parsed.y !== undefined
                ? item.parsed.y : item.parsed;
              return ` ${item.dataset.label || item.label}: ${formatter(value)}`;
            }
          }
        }
      },
      scales: (type === 'doughnut' || type === 'pie') ? {} : {
        x: { stacked, grid: { display: false }, ticks: { color: text, font: { size: 11 } },
             border: { color: grid } },
        y: { stacked, beginAtZero: true,
             grid: { color: grid, drawBorder: false },
             ticks: { color: text, font: { size: 11 },
                      callback: (v) => formatter(v).replace(/\.00$/, '') },
             border: { display: false } }
      }
    }
  });

  return () => { try { chart.destroy(); } catch (err) { /* already gone */ } };
}

export default { drawChart };
