import { CommitSigningResult } from './types';
import { formatDate } from './utils';

function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function generateHtmlReport(results: CommitSigningResult[]): string {
    const totalUsers = results.length;
    const signed = results.filter((r) => r.isSigned === true).length;
    const unsigned = results.filter((r) => r.isSigned === false).length;
    const noPr = results.filter((r) => r.isSigned === null).length;
    const orgs = [...new Set(results.map((r) => r.organization))].sort();

    // Collect unique individual team names from comma-separated values
    const teamSet = new Set<string>();
    for (const r of results) {
        if (r.team) {
            for (const t of r.team.split(', ')) teamSet.add(t);
        }
    }
    const teamsList = [...teamSet].sort();

    const leafTeamSet = new Set<string>();
    for (const r of results) {
        if (r.leafTeam) leafTeamSet.add(r.leafTeam);
    }
    const leafTeamsList = [...leafTeamSet].sort();

    const orgOptions = orgs.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('\n');
    const teamOptions = teamsList.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('\n');
    const leafTeamOptions = leafTeamsList.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('\n');

    const rows = results
        .map((r) => {
            const signedAttr = r.isSigned === null ? 'none' : r.isSigned ? 'true' : 'false';
            const teamsAttr = r.team ? escapeHtml(r.team.toLowerCase()) : '';
            const badge =
                r.isSigned === true
                    ? '<span class="badge signed">Signed</span>'
                    : r.isSigned === false
                      ? '<span class="badge unsigned">Unsigned</span>'
                      : '<span class="badge nopr">No PR</span>';

            const prLink = r.lastPrUrl
                ? `<a href="${escapeHtml(r.lastPrUrl)}" target="_blank">${escapeHtml(r.lastPrTitle || '—')}</a>`
                : '—';

            const commitLink = r.lastCommitUrl
                ? `<a href="${escapeHtml(r.lastCommitUrl)}" target="_blank">${r.lastCommitSha?.slice(0, 7) || '—'}</a>`
                : '—';

            const signedSort = r.isSigned === true ? '1' : r.isSigned === false ? '2' : '3';

            const leafTeamAttr = r.leafTeam ? escapeHtml(r.leafTeam.toLowerCase()) : '';

            return `<tr data-org="${escapeHtml(r.organization)}" data-signed="${signedAttr}" data-username="${escapeHtml(r.username.toLowerCase())}" data-teams="${teamsAttr}" data-leafteam="${leafTeamAttr}">
    <td data-sort="${escapeHtml(r.username.toLowerCase())}"><a href="https://github.com/${escapeHtml(r.username)}" target="_blank">${escapeHtml(r.username)}</a></td>
    <td data-sort="${escapeHtml(r.organization)}">${escapeHtml(r.organization)}</td>
    <td data-sort="${escapeHtml((r.team || '').toLowerCase())}">${escapeHtml(r.team || '—')}</td>
    <td data-sort="${escapeHtml((r.leafTeam || '').toLowerCase())}">${escapeHtml(r.leafTeam || '—')}</td>
    <td data-sort="${escapeHtml((r.lastPrTitle || '').toLowerCase())}">${prLink}</td>
    <td data-sort="${r.lastCommitSha || ''}">${commitLink}</td>
    <td data-sort="${r.commitDate || ''}">${formatDate(r.commitDate)}</td>
    <td data-sort="${signedSort}">${badge}</td>
    <td data-sort="${escapeHtml((r.verificationReason || '').toLowerCase())}">${escapeHtml(r.verificationReason || '—')}</td>
    <td data-sort="${escapeHtml((r.error || '').toLowerCase())}">${escapeHtml(r.error || '')}</td>
</tr>`;
        })
        .join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>GitHub Commit Signing Report</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='12' fill='%2324292f'/><path d='M32 8C18.7 8 8 18.7 8 32c0 10.6 6.9 19.6 16.4 22.8 1.2.2 1.6-.5 1.6-1.1v-4.2c-6.7 1.5-8.1-2.8-8.1-2.8-1.1-2.8-2.7-3.5-2.7-3.5-2.2-1.5.2-1.5.2-1.5 2.4.2 3.7 2.5 3.7 2.5 2.1 3.7 5.6 2.6 7 2 .2-1.6.8-2.6 1.5-3.2-5.3-.6-10.9-2.7-10.9-11.9 0-2.6.9-4.8 2.5-6.4-.3-.6-1.1-3.1.2-6.4 0 0 2-.6 6.5 2.5 1.9-.5 3.9-.8 5.9-.8s4 .3 5.9.8c4.5-3.1 6.5-2.5 6.5-2.5 1.3 3.3.5 5.8.2 6.4 1.5 1.7 2.5 3.8 2.5 6.4 0 9.2-5.6 11.2-10.9 11.8.9.7 1.6 2.2 1.6 4.5v6.6c0 .6.4 1.4 1.6 1.1C49.1 51.6 56 42.6 56 32 56 18.7 45.3 8 32 8z' fill='white'/><path d='M44 40l-7-7m0 0l-5 5m5-5l5 5m-5-5l-7-7' stroke='%231a7f37' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'/><circle cx='44' cy='22' r='9' fill='none' stroke='%231a7f37' stroke-width='3'/><path d='M40 22l2.5 2.5L47 19' stroke='%231a7f37' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'/></svg>">
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f6f8fa; color: #24292f; padding: 20px; }
.container { max-width: 1400px; margin: 0 auto; }
h1 { font-size: 24px; margin-bottom: 8px; }
.subtitle { color: #57606a; margin-bottom: 20px; font-size: 14px; }

.stats { display: flex; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
.stat-card { background: #fff; border: 1px solid #d0d7de; border-radius: 8px; padding: 16px 24px; text-align: center; min-width: 120px; }
.stat-card .number { font-size: 28px; font-weight: 700; }
.stat-card .label { font-size: 12px; color: #57606a; text-transform: uppercase; letter-spacing: 0.5px; }
.stat-card.green .number { color: #1a7f37; }
.stat-card.red .number { color: #cf222e; }
.stat-card.gray .number { color: #57606a; }

.filters { display: flex; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; align-items: center; }
.filters label { font-size: 13px; font-weight: 600; color: #57606a; }
.filters select, .filters input { padding: 6px 12px; border: 1px solid #d0d7de; border-radius: 6px; font-size: 14px; background: #fff; min-width: 250px; }
.filters input { width: 220px; }
.filter-count { font-size: 13px; color: #57606a; margin-left: auto; }
.sort-help { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: #d0d7de; color: #57606a; font-size: 11px; font-weight: 700; cursor: help; margin-left: 8px; position: relative; }
.sort-help .sort-tooltip { display: none; position: absolute; bottom: 130%; left: 50%; transform: translateX(-50%); background: #24292f; color: #fff; padding: 6px 10px; border-radius: 6px; font-size: 12px; font-weight: 400; white-space: nowrap; z-index: 10; }
.sort-help .sort-tooltip::after { content: ''; position: absolute; top: 100%; left: 50%; transform: translateX(-50%); border: 5px solid transparent; border-top-color: #24292f; }
.sort-help:hover .sort-tooltip { display: block; }

table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #d0d7de; border-radius: 8px; overflow: hidden; }
thead { background: #f6f8fa; }
th { text-align: left; padding: 10px 12px; font-size: 12px; font-weight: 600; color: #57606a; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid #d0d7de; cursor: pointer; user-select: none; white-space: nowrap; }
th:hover { color: #24292f; }
th .sort-arrow { font-size: 10px; margin-left: 4px; color: #8b949e; }
th .sort-arrow.active { color: #0969da; }
th .sort-order { font-size: 9px; color: #0969da; margin-left: 1px; vertical-align: super; }
td:nth-child(4) { white-space: nowrap; min-width: 160px; }
td:nth-child(7) { white-space: nowrap; min-width: 100px; }
td { padding: 10px 12px; font-size: 14px; border-bottom: 1px solid #eaeef2; }
tr:last-child td { border-bottom: none; }
tbody tr:hover { background: #f6f8fa; }

a { color: #0969da; text-decoration: none; }
a:hover { text-decoration: underline; }

.badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 12px; font-weight: 600; }
.badge.signed { background: #dafbe1; color: #1a7f37; }
.badge.unsigned { background: #ffebe9; color: #cf222e; }
.badge.nopr { background: #eaeef2; color: #57606a; }

tr.hidden { display: none; }

@media print {
    body { background: #fff; padding: 0; }
    .filters { display: none; }
    .stat-card { border: 1px solid #ccc; }
}
@media (max-width: 768px) {
    table { font-size: 12px; }
    td, th { padding: 6px 8px; }
    .filters { flex-direction: column; }
    .filters input { width: 100%; }
}
</style>
</head>
<body>
<div class="container">
    <h1>GitHub Commit Signing Report</h1>
    <p class="subtitle">Generated on ${new Date().toISOString().slice(0, 10)}</p>

    <div class="stats">
        <div class="stat-card"><div class="number">${totalUsers}</div><div class="label">Total Users</div></div>
        <div class="stat-card green"><div class="number">${signed}</div><div class="label">Signed</div></div>
        <div class="stat-card red"><div class="number">${unsigned}</div><div class="label">Unsigned</div></div>
        <div class="stat-card gray"><div class="number">${noPr}</div><div class="label">No PR</div></div>
    </div>

    <div class="filters">
        <div>
            <label for="orgFilter">Organization:</label>
            <select id="orgFilter">
                <option value="">All</option>
                ${orgOptions}
            </select>
        </div>
        <div>
            <label for="teamFilter">Team:</label>
            <select id="teamFilter">
                <option value="">All</option>
                ${teamOptions}
            </select>
        </div>
        <div>
            <label for="leafTeamFilter">Leaf Team:</label>
            <select id="leafTeamFilter">
                <option value="">All</option>
                ${leafTeamOptions}
            </select>
        </div>
        <div>
            <label for="statusFilter">Status:</label>
            <select id="statusFilter">
                <option value="">All</option>
                <option value="true">Signed</option>
                <option value="false">Unsigned</option>
                <option value="none">No PR</option>
            </select>
        </div>
        <div>
            <label for="searchInput">Search:</label>
            <input type="text" id="searchInput" placeholder="Filter by username...">
        </div>
        <span class="filter-count" id="filterCount"></span>
        <span class="sort-help">?<span class="sort-tooltip">Click column to sort. Shift+click to add secondary sort.</span></span>
    </div>

    <table>
        <thead>
            <tr>
                <th data-col="0">Username <span class="sort-arrow"></span></th>
                <th data-col="1">Organization <span class="sort-arrow"></span></th>
                <th data-col="2">Team <span class="sort-arrow"></span></th>
                <th data-col="3">Leaf Team <span class="sort-arrow"></span></th>
                <th data-col="4">Last PR <span class="sort-arrow"></span></th>
                <th data-col="5">Commit <span class="sort-arrow"></span></th>
                <th data-col="6">Date <span class="sort-arrow"></span></th>
                <th data-col="7">Signed? <span class="sort-arrow"></span></th>
                <th data-col="8">Reason <span class="sort-arrow"></span></th>
                <th data-col="9">Error <span class="sort-arrow"></span></th>
            </tr>
        </thead>
        <tbody id="resultsBody">
            ${rows}
        </tbody>
    </table>
</div>

<script>
(function() {
    var orgFilter = document.getElementById('orgFilter');
    var teamFilter = document.getElementById('teamFilter');
    var leafTeamFilter = document.getElementById('leafTeamFilter');
    var statusFilter = document.getElementById('statusFilter');
    var searchInput = document.getElementById('searchInput');
    var filterCount = document.getElementById('filterCount');
    var tbody = document.getElementById('resultsBody');
    var headers = document.querySelectorAll('thead th[data-col]');

    // Sort state: array of { col, dir } for multi-column sort
    var sortKeys = [];

    function applyFilters() {
        var rows = tbody.querySelectorAll('tr');
        var org = orgFilter.value;
        var team = teamFilter.value.toLowerCase();
        var leafTeam = leafTeamFilter.value.toLowerCase();
        var status = statusFilter.value;
        var search = searchInput.value.toLowerCase().trim();
        var visible = 0;

        for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            var matchOrg = !org || row.getAttribute('data-org') === org;
            var matchTeam = !team || row.getAttribute('data-teams').indexOf(team) !== -1;
            var matchLeafTeam = !leafTeam || row.getAttribute('data-leafteam') === leafTeam;
            var matchStatus = !status || row.getAttribute('data-signed') === status;
            var matchSearch = !search || row.getAttribute('data-username').indexOf(search) !== -1;

            if (matchOrg && matchTeam && matchLeafTeam && matchStatus && matchSearch) {
                row.classList.remove('hidden');
                visible++;
            } else {
                row.classList.add('hidden');
            }
        }

        filterCount.textContent = 'Showing ' + visible + ' of ' + rows.length + ' users';
    }

    function applySort() {
        if (sortKeys.length === 0) return;
        var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));

        rows.sort(function(a, b) {
            for (var i = 0; i < sortKeys.length; i++) {
                var col = sortKeys[i].col;
                var dir = sortKeys[i].dir;
                var aVal = a.children[col].getAttribute('data-sort') || '';
                var bVal = b.children[col].getAttribute('data-sort') || '';
                var cmp = aVal.localeCompare(bVal, undefined, { numeric: true });
                if (cmp !== 0) return dir === 'asc' ? cmp : -cmp;
            }
            return 0;
        });

        for (var i = 0; i < rows.length; i++) {
            tbody.appendChild(rows[i]);
        }
    }

    function updateSortIndicators() {
        for (var i = 0; i < headers.length; i++) {
            var arrow = headers[i].querySelector('.sort-arrow');
            var existing = headers[i].querySelector('.sort-order');
            if (existing) existing.remove();
            arrow.textContent = '';
            arrow.classList.remove('active');
        }

        for (var i = 0; i < sortKeys.length; i++) {
            var th = headers[sortKeys[i].col];
            var arrow = th.querySelector('.sort-arrow');
            arrow.textContent = sortKeys[i].dir === 'asc' ? '\u25B2' : '\u25BC';
            arrow.classList.add('active');
            if (sortKeys.length > 1) {
                var order = document.createElement('span');
                order.className = 'sort-order';
                order.textContent = String(i + 1);
                arrow.after(order);
            }
        }
    }

    function onHeaderClick(e) {
        var th = e.currentTarget;
        var col = parseInt(th.getAttribute('data-col'), 10);
        var isShift = e.shiftKey;

        // Find existing sort key for this column
        var existingIdx = -1;
        for (var i = 0; i < sortKeys.length; i++) {
            if (sortKeys[i].col === col) { existingIdx = i; break; }
        }

        if (isShift) {
            // Multi-sort: add or toggle this column
            if (existingIdx !== -1) {
                if (sortKeys[existingIdx].dir === 'asc') {
                    sortKeys[existingIdx].dir = 'desc';
                } else {
                    sortKeys.splice(existingIdx, 1);
                }
            } else {
                sortKeys.push({ col: col, dir: 'asc' });
            }
        } else {
            // Single sort: reset to just this column
            if (existingIdx !== -1 && sortKeys.length === 1) {
                if (sortKeys[0].dir === 'asc') {
                    sortKeys[0].dir = 'desc';
                } else {
                    sortKeys = [];
                }
            } else {
                sortKeys = [{ col: col, dir: 'asc' }];
            }
        }

        updateSortIndicators();
        applySort();
        applyFilters();
    }

    for (var i = 0; i < headers.length; i++) {
        headers[i].addEventListener('click', onHeaderClick);
    }

    orgFilter.addEventListener('change', applyFilters);
    teamFilter.addEventListener('change', applyFilters);
    leafTeamFilter.addEventListener('change', applyFilters);
    statusFilter.addEventListener('change', applyFilters);
    searchInput.addEventListener('input', applyFilters);
    applyFilters();
})();
</script>
</body>
</html>`;
}
