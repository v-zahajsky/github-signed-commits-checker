import { Actor, log } from 'apify';
import { ActorInput } from './types';
import { createOctokitClient, fetchOrgMembers, fetchTeamMembers, processUser } from './github';
import { generateHtmlReport } from './report';

Actor.main(async () => {
    const input = await Actor.getInput<ActorInput>();
    if (!input?.githubToken || (!input?.organizations?.length && !input?.teams?.length)) {
        throw new Error('Missing required input: githubToken and at least one organization or team must be provided.');
    }

    const { githubToken, organizations = [], teams = [], recursiveTeams = false, ignoreUsernames = [] } = input;
    const ignoreSet = new Set(ignoreUsernames.map((u) => u.toLowerCase()));

    const octokit = createOctokitClient(githubToken);

    // Verify token works
    try {
        await octokit.rest.users.getAuthenticated();
    } catch {
        throw new Error('Invalid GitHub token. Please provide a valid Personal Access Token.');
    }

    // Collect unique usernames, map user→teams + leaf team, and gather all orgs
    const userTeams = new Map<string, Set<string>>();
    const userLeafTeam = new Map<string, string>();
    const allOrgs = new Set<string>(organizations);

    // Collect members from teams
    for (const teamPath of teams) {
        const [org, teamSlug] = teamPath.split('/');
        if (!org || !teamSlug) {
            log.warning(`Invalid team format "${teamPath}" — expected "org/team-slug". Skipping.`);
            continue;
        }

        allOrgs.add(org);
        log.info(`Fetching members of team: ${org}/${teamSlug}${recursiveTeams ? ' (recursive)' : ''}`);

        const members = await fetchTeamMembers(octokit, org, teamSlug, recursiveTeams);
        if (members.length === 0) {
            log.warning(`No members found for team "${org}/${teamSlug}".`);
            continue;
        }

        log.info(`Found ${members.length} members in team "${org}/${teamSlug}".`);
        for (const m of members) {
            if (!userTeams.has(m.login)) userTeams.set(m.login, new Set());
            userTeams.get(m.login)!.add(teamSlug);
            // Keep the deepest (leaf) team — later teams overwrite if deeper
            userLeafTeam.set(m.login, m.leafTeam);
        }
    }

    // If no teams specified, collect members from all orgs
    if (teams.length === 0) {
        for (const org of organizations) {
            log.info(`Fetching members of organization: ${org}`);

            const members = await fetchOrgMembers(octokit, org);
            if (members.length === 0) {
                log.warning(`No members found for org "${org}" (may lack access or org doesn't exist).`);
                continue;
            }

            log.info(`Found ${members.length} members in "${org}".`);
            for (const m of members) {
                if (!userTeams.has(m)) userTeams.set(m, new Set());
            }
        }
    }

    // Remove ignored usernames
    for (const ignored of ignoreSet) {
        for (const u of userTeams.keys()) {
            if (u.toLowerCase() === ignored) userTeams.delete(u);
        }
    }

    // Process each unique user — search latest PR across all orgs
    const orgsArray = [...allOrgs];
    log.info(`Checking ${userTeams.size} unique users across orgs: ${orgsArray.join(', ')}`);
    if (ignoreSet.size > 0) log.info(`Ignoring: ${[...ignoreSet].join(', ')}`);

    const allResults = [];
    for (const [username, teamSet] of userTeams) {
        log.info(`  Checking ${username}...`);
        const result = await processUser(octokit, username, orgsArray);
        result.team = teamSet.size > 0 ? [...teamSet].join(', ') : null;
        result.leafTeam = userLeafTeam.get(username) || null;
        allResults.push(result);
        await Actor.pushData(result);

        const status = result.isSigned === true ? 'SIGNED' : result.isSigned === false ? 'UNSIGNED' : 'NO PR';
        log.info(`  ${username}: ${status}`);
    }

    // Generate and store HTML report
    const htmlReport = generateHtmlReport(allResults);
    await Actor.setValue('report', htmlReport, { contentType: 'text/html' });

    // Summary
    const signed = allResults.filter((r) => r.isSigned === true).length;
    const unsigned = allResults.filter((r) => r.isSigned === false).length;
    const noPr = allResults.filter((r) => r.isSigned === null).length;

    log.info('=== SUMMARY ===');
    log.info(`Total users: ${allResults.length}`);
    log.info(`Signed: ${signed} | Unsigned: ${unsigned} | No PR: ${noPr}`);
    log.info('HTML report saved to Key-Value Store under key "report".');
});
