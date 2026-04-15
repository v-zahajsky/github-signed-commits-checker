import { describe, it, expect } from 'vitest';
import {
    createOctokitClient,
    fetchRecentPrsForUser,
    fetchUserCommitOnPr,
    processUser,
} from './github';

const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) {
    throw new Error('GITHUB_TOKEN environment variable is required to run tests');
}
const ORGS = ['apify-projects', 'apify-store'];

const octokit = createOctokitClient(TOKEN);

// ── fetchRecentPrsForUser ─────────────────────────────────────────────

describe('fetchRecentPrsForUser', () => {
    it('finds PRs for a user with known PRs', async () => {
        const prs = await fetchRecentPrsForUser(octokit, 'JJetmar', ORGS);
        expect(prs.length).toBeGreaterThan(0);
        expect(prs[0].owner).toBeTruthy();
        expect(prs[0].repo).toBeTruthy();
        expect(prs[0].prNumber).toBeGreaterThan(0);
        expect(prs[0].prUrl).toContain('github.com');
    }, 30_000);

    it('returns empty for a non-existent user', async () => {
        const prs = await fetchRecentPrsForUser(octokit, 'thisuserdoesnotexist999999', ORGS);
        expect(prs).toEqual([]);
    }, 30_000);
});

// ── fetchUserCommitOnPr (specific known PRs — stable assertions) ──────

describe('fetchUserCommitOnPr', () => {
    // Case 1: user's own commit, GPG signed
    it('returns verified commit when user signs (JJetmar on thorn#264)', async () => {
        const commit = await fetchUserCommitOnPr(octokit, 'apify-projects', 'thorn', 264, 'JJetmar');
        expect(commit).not.toBeNull();
        expect(commit!.verified).toBe(true);
        expect(commit!.verificationReason).toBe('valid');
    }, 30_000);

    // Case 2: PR with multiple authors — must NOT pick another user's signed commit
    it('picks only the target user commit, ignoring other authors (zpelechova on contact-info#403)', async () => {
        // PR has: zpelechova (unsigned) + oklinov/web-flow merge (signed)
        const commit = await fetchUserCommitOnPr(octokit, 'apify-store', 'contact-info', 403, 'zpelechova');
        expect(commit).not.toBeNull();
        expect(commit!.verified).toBe(false);
        expect(commit!.verificationReason).toBe('unsigned');
    }, 30_000);

    // Case 3: commit via GitHub web UI (author matches, committer is web-flow)
    it('finds commit made via GitHub web UI (apify-alexey on instagram#1213)', async () => {
        const commit = await fetchUserCommitOnPr(octokit, 'apify-store', 'instagram', 1213, 'apify-alexey');
        expect(commit).not.toBeNull();
        expect(commit!.sha).toBeTruthy();
    }, 30_000);

    // Case 4: author.login is null (git config not linked to GitHub account)
    it('falls back to all commits when no author.login match (OlehVeselov92 on pod-a-skills#13)', async () => {
        const commit = await fetchUserCommitOnPr(octokit, 'apify-projects', 'pod-a-skills', 13, 'OlehVeselov92');
        expect(commit).not.toBeNull();
        expect(commit!.sha).toBeTruthy();
    }, 30_000);
});

// ── processUser (full flow) ───────────────────────────────────────────

describe('processUser', () => {
    // Picks the PR with the newest commit, not the most recently updated PR
    it('picks the PR with the newest commit, not just most recently updated', async () => {
        const result = await processUser(octokit, 'JJetmar', ORGS);
        expect(result.lastPrUrl).toBeTruthy();
        expect(result.lastCommitSha).toBeTruthy();
        expect(result.isSigned).not.toBeNull();
        expect(result.error).toBeUndefined();
        // JJetmar's newest commit is signed (on a recent PR), not old unsigned commits on an "updated" PR
        expect(result.isSigned).toBe(true);
    }, 60_000);

    it('does not false-positive on GitHub merge/squash commits', async () => {
        // zpelechova does not sign commits; GitHub merge commits must not make her appear signed
        const result = await processUser(octokit, 'zpelechova', ORGS);
        expect(result.isSigned).toBe(false);
        expect(result.verificationStatus).toBe('unsigned');
        expect(result.error).toBeUndefined();
    }, 60_000);

    it('returns result for user with web-flow committer commits (apify-alexey)', async () => {
        const result = await processUser(octokit, 'apify-alexey', ORGS);
        expect(result.lastPrUrl).toBeTruthy();
        expect(result.lastCommitSha).toBeTruthy();
        expect(result.isSigned).not.toBeNull();
        expect(result.error).toBeUndefined();
    }, 60_000);

    it('returns result for user with unlinked git config (OlehVeselov92)', async () => {
        const result = await processUser(octokit, 'OlehVeselov92', ORGS);
        expect(result.lastPrUrl).toBeTruthy();
        expect(result.lastCommitSha).toBeTruthy();
        expect(result.isSigned).not.toBeNull();
        expect(result.error).toBeUndefined();
    }, 60_000);

    it('returns null isSigned and error for unknown user', async () => {
        const result = await processUser(octokit, 'thisuserdoesnotexist999999', ORGS);
        expect(result.isSigned).toBeNull();
        expect(result.error).toBeTruthy();
    }, 30_000);
});
