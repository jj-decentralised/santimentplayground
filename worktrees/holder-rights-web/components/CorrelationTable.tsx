"use client";

import { CorrelationRow } from "@/lib/types";

const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2
});

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

export default function CorrelationTable({ rows }: { rows: CorrelationRow[] }) {
  return (
    <div className="table-card">
      <div className="table-card__title">Rights vs Metrics (Log-Scaled)</div>
      <table className="data-table">
        <thead>
          <tr>
            <th>Metric</th>
            <th>Point-Biserial</th>
            <th>Spearman</th>
            <th>Cohen's d</th>
            <th>t-stat</th>
            <th>p-value</th>
            <th>Rights / Control</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.metric}>
              <td>
                <div className="cell-title">{row.label}</div>
                <div className="cell-sub">{row.metric}</div>
              </td>
              <td>
                {row.point_biserial !== null && row.point_biserial !== undefined
                  ? percent.format(row.point_biserial)
                  : "N/A"}
              </td>
              <td>
                {row.spearman !== null && row.spearman !== undefined ? percent.format(row.spearman) : "N/A"}
              </td>
              <td>
                {row.cohens_d !== null && row.cohens_d !== undefined ? number.format(row.cohens_d) : "N/A"}
              </td>
              <td>{row.t_stat !== null && row.t_stat !== undefined ? number.format(row.t_stat) : "N/A"}</td>
              <td>{row.p_value !== null && row.p_value !== undefined ? number.format(row.p_value) : "N/A"}</td>
              <td>
                {row.n_rights ?? "N/A"} / {row.n_control ?? "N/A"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
