export function parseRepoFromUrl(apiUrl: string): { owner: string; repo: string } {
    // Parses "https://api.github.com/repos/{owner}/{repo}" format
    const parts = apiUrl.replace(/\/$/, '').split('/');
    return {
        owner: parts[parts.length - 2],
        repo: parts[parts.length - 1],
    };
}

export function formatDate(isoDate: string | null): string {
    if (!isoDate) return '—';
    const d = new Date(isoDate);
    return d.toISOString().slice(0, 10);
}
