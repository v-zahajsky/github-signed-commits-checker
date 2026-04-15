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

interface PrInfo {
    title: string;
    prUrl: string;
    prNumber: number;
    owner: string;
    repo: string;
}

export async function fetchRecentPrsForUser(
    octokit: Octokit,
    username: string,
    orgs: string[],
): Promise<PrInfo[]> {
    try {
        const orgFilter = orgs.map((o) => `org:${o}`).join(' ');
        const query = `author:${username} ${orgFilter} is:pr`;
        const { data } = await octokit.rest.search.issuesAndPullRequests({
            q: query,
            sort: 'updated',
            order: 'desc',
            per_page: 5,
        });

        if (data.total_count === 0 || data.items.length === 0) {
            return [];
        }

        return data.items.map((item) => {
            const { owner, repo } = parseRepoFromUrl(item.repository_url);
            return {
                title: item.title,
                prUrl: item.html_url,
                prNumber: item.number,
                owner,
                repo,
            };
        });
    } catch (error: any) {
        log.warning(`PR search failed for user "${username}": ${error.message}`);
        return [];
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

export async function fetchUserCommitOnPr(
    octokit: Octokit,
    owner: string,
    repo: string,
    prNumber: number,
    username: string,
): Promise<CommitInfo | null> {
    try {
        const commits = await octokit.paginate(octokit.rest.pulls.listCommits, {
            owner,
            repo,
            pull_number: prNumber,
            per_page: 100,
        });

        if (commits.length === 0) return null;

        // Find the last commit authored by the user
        const userCommits = commits.filter((c: any) =>
            c.author?.login?.toLowerCase() === username.toLowerCase(),
        );

        // Fallback: if no login match (git config not linked to GitHub), use all commits
        const pool = userCommits.length > 0 ? userCommits : commits;
        const target = pool[pool.length - 1] as any;

        // Fetch full commit to get reliable verification data
        const { data: fullCommit } = await octokit.rest.repos.getCommit({
            owner,
            repo,
            ref: (target as any).sha,
        });

        const verification = fullCommit.commit?.verification;

        return {
            sha: fullCommit.sha,
            url: `https://github.com/${owner}/${repo}/commit/${fullCommit.sha}`,
            date: fullCommit.commit?.author?.date ?? null,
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
        const prs = await fetchRecentPrsForUser(octokit, username, orgs);

        if (prs.length === 0) {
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

        // Check recent PRs and pick the one with the newest commit by this user
        let bestPr: PrInfo | null = null;
        let bestCommit: CommitInfo | null = null;

        for (const pr of prs) {
            const commit = await fetchUserCommitOnPr(octokit, pr.owner, pr.repo, pr.prNumber, username);
            if (!commit || !commit.date) continue;
            if (!bestCommit || !bestCommit.date || commit.date > bestCommit.date) {
                bestPr = pr;
                bestCommit = commit;
            }
        }

        if (!bestPr || !bestCommit) {
            return {
                username,
                organization: prs[0].owner,
                team: null, leafTeam: null,
                lastPrTitle: prs[0].title,
                lastPrUrl: prs[0].prUrl,
                lastCommitSha: null,
                lastCommitUrl: null,
                commitDate: null,
                isSigned: null,
                verificationStatus: null,
                verificationReason: null,
                error: 'No commits by this user found on recent PRs',
            };
        }

        return {
            username,
            organization: bestPr.owner,
            team: null, leafTeam: null,
            lastPrTitle: bestPr.title,
            lastPrUrl: bestPr.prUrl,
            lastCommitSha: bestCommit.sha,
            lastCommitUrl: bestCommit.url,
            commitDate: bestCommit.date,
            isSigned: bestCommit.verified,
            verificationStatus: bestCommit.verificationStatus,
            verificationReason: bestCommit.verificationReason,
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
