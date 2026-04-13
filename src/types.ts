export interface ActorInput {
    githubToken: string;
    organizations: string[];
    teams: string[];
    recursiveTeams: boolean;
    ignoreUsernames: string[];
    includePrivateRepos: boolean;
}

export interface CommitSigningResult {
    username: string;
    organization: string;
    team: string | null;
    leafTeam: string | null;
    lastPrTitle: string | null;
    lastPrUrl: string | null;
    lastCommitSha: string | null;
    lastCommitUrl: string | null;
    commitDate: string | null;
    isSigned: boolean | null;
    verificationStatus: string | null;
    verificationReason: string | null;
    error?: string;
}
