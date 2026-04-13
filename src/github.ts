import { Octokit } from '@octokit/rest';
import { throttling } from '@octokit/plugin-throttling';
import { log } from 'apify';
import { CommitSigningResult } from './types';
import { parseRepoFromUrl } from './utils';

const ThrottledOctokit = Octokit.plugin(throttling);

export function createOctokitClient(token: string): Octokit {
    return new ThrottledOctokit({
        auth: token,
        throttle: {
            onRateLimit: (retryAfter: number, options: any, _octokit: any, retryCount: number) => {
                log.warning(`Rate limit hit for ${options.method} ${options.url} — retrying after ${retryAfter}s (attempt ${retryCount + 1})`);
                return retryCount < 2;
            },
            onSecondaryRateLimit: (_retryAfter: number, options: any, _octokit: any, retryCount: number) => {
                log.warning(`Secondary rate limit hit for ${options.method} ${options.url}`);
                return retryCount < 1;
            },
        },
    });
}

export async function fetchOrgMembers(octokit: Octokit, org: string): Promise<string[]> {
    try {
        const members = await octokit.paginate(octokit.rest.orgs.listMembers, {
            org,
            per_page: 100,
        });
        return members.map((m: any) => m.login);
    } catch (error: any) {
        if (error.status === 404 || error.status === 403) {
            log.warning(`Cannot access org "${org}" (${error.status}). Skipping.`);
            return [];
        }
        throw error;
    }
}

export interface TeamMember {
    login: string;
    leafTeam: string;
}

export async function fetchTeamMembers(
    octokit: Octokit,
    org: string,
    teamSlug: string,
    recursive: boolean,
): Promise<TeamMember[]> {
    try {
        const directMembers = await octokit.paginate(octokit.rest.teams.listMembersInOrg, {
            org,
            team_slug: teamSlug,
            per_page: 100,
        });

        // Map login → deepest team they belong to
        const memberMap = new Map<string, string>();
        for (const m of directMembers) {
            memberMap.set((m as any).login, teamSlug);
        }

        if (recursive) {
            const childTeams = await octokit.paginate(octokit.rest.teams.listChildInOrg, {
                org,
                team_slug: teamSlug,
                per_page: 100,
            });
            for (const child of childTeams) {
                const childMembers = await fetchTeamMembers(octokit, org, child.slug, true);
                for (const cm of childMembers) {
                    // Child team is always deeper, so overwrite
                    memberMap.set(cm.login, cm.leafTeam);
                }
            }
        }

        return [...memberMap.entries()].map(([login, leafTeam]) => ({ login, leafTeam }));
    } catch (error: any) {
        if (error.status === 404 || error.status === 403) {
            log.warning(`Cannot access team "${org}/${teamSlug}" (${error.status}). Skipping.`);
            return [];
        }
        throw error;
    }
}

interface SearchPrResult {
    title: string;
    prUrl: string;
    prNumber: number;
    owner: string;
    repo: string;
}

export async function fetchLatestPrForUser(
    octokit: Octokit,
    username: string,
    orgs: string[],
): Promise<SearchPrResult | null> {
    try {
        const orgFilter = orgs.map((o) => `org:${o}`).join(' ');
        const query = `author:${username} ${orgFilter} is:pr sort:updated-desc`;
        const { data } = await octokit.rest.search.issuesAndPullRequests({
            q: query,
            per_page: 1,
        });

        if (data.total_count === 0 || data.items.length === 0) {
            return null;
        }

        const item = data.items[0];
        const { owner, repo } = parseRepoFromUrl(item.repository_url);

        return {
            title: item.title,
            prUrl: item.html_url,
            prNumber: item.number,
            owner,
            repo,
        };
    } catch (error: any) {
        log.warning(`Search failed for user "${username}": ${error.message}`);
        return null;
    }
}

interface CommitInfo {
    sha: string;
    url: string;
    date: string | null;
    verified: boolean;
    verificationStatus: string;
    verificationReason: string;
}

export async function fetchLastCommitOnPr(
    octokit: Octokit,
    owner: string,
    repo: string,
    prNumber: number,
): Promise<CommitInfo | null> {
    try {
        const commits = await octokit.paginate(octokit.rest.pulls.listCommits, {
            owner,
            repo,
            pull_number: prNumber,
            per_page: 100,
        });

        if (commits.length === 0) return null;

        const last = commits[commits.length - 1] as any;
        const verification = last.commit?.verification;

        return {
            sha: last.sha,
            url: `https://github.com/${owner}/${repo}/commit/${last.sha}`,
            date: last.commit?.author?.date ?? null,
            verified: verification?.verified ?? false,
            verificationStatus: verification?.verified ? 'verified' : 'unsigned',
            verificationReason: verification?.reason ?? 'unknown',
        };
    } catch (error: any) {
        log.warning(`Failed to fetch commits for PR #${prNumber} in ${owner}/${repo}: ${error.message}`);
        return null;
    }
}

export async function processUser(
    octokit: Octokit,
    username: string,
    orgs: string[],
): Promise<CommitSigningResult> {
    try {
        const pr = await fetchLatestPrForUser(octokit, username, orgs);

        if (!pr) {
            return {
                username,
                organization: orgs.join(', '),
                team: null, leafTeam: null,
                lastPrTitle: null,
                lastPrUrl: null,
                lastCommitSha: null,
                lastCommitUrl: null,
                commitDate: null,
                isSigned: null,
                verificationStatus: null,
                verificationReason: null,
                error: 'No PRs found',
            };
        }

        const commit = await fetchLastCommitOnPr(octokit, pr.owner, pr.repo, pr.prNumber);

        if (!commit) {
            return {
                username,
                organization: pr.owner,
                team: null, leafTeam: null,
                lastPrTitle: pr.title,
                lastPrUrl: pr.prUrl,
                lastCommitSha: null,
                lastCommitUrl: null,
                commitDate: null,
                isSigned: null,
                verificationStatus: null,
                verificationReason: null,
                error: 'No commits found on the PR',
            };
        }

        return {
            username,
            organization: pr.owner,
            team: null, leafTeam: null,
            lastPrTitle: pr.title,
            lastPrUrl: pr.prUrl,
            lastCommitSha: commit.sha,
            lastCommitUrl: commit.url,
            commitDate: commit.date,
            isSigned: commit.verified,
            verificationStatus: commit.verificationStatus,
            verificationReason: commit.verificationReason,
        };
    } catch (error: any) {
        log.error(`Error processing user "${username}": ${error.message}`);
        return {
            username,
            organization: orgs.join(', '),
            team: null, leafTeam: null,
            lastPrTitle: null,
            lastPrUrl: null,
            lastCommitSha: null,
            lastCommitUrl: null,
            commitDate: null,
            isSigned: null,
            verificationStatus: null,
            verificationReason: null,
            error: error.message,
        };
    }
}
