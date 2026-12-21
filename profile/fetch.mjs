import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_DIR = path.join(__dirname, 'data');
const OUTPUT_PATH = path.join(DATA_DIR, 'github.json');

const GRAPHQL_QUERY = `
query($login: String!) {
  user(login: $login) {
    login
    name
    followers {
      totalCount
    }
    pullRequests {
      totalCount
    }
    issues {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      totalRepositoryContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
    repositories(
      first: 100
      ownerAffiliations: OWNER
      isFork: false
      orderBy: { field: UPDATED_AT, direction: DESC }
    ) {
      totalCount
      nodes {
        name
        stargazerCount
        isPrivate
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

function levelToNum(level) {
  switch (level) {
    case 'FIRST_QUARTILE':
      return 1;
    case 'SECOND_QUARTILE':
      return 2;
    case 'THIRD_QUARTILE':
      return 3;
    case 'FOURTH_QUARTILE':
      return 4;
    default:
      return 0;
  }
}

function computeStreaks(days) {
  let longest = { count: 0, start: null, end: null };
  let run = { count: 0, start: null, end: null };

  for (const day of days) {
    if (day.count > 0) {
      if (run.count === 0) run.start = day.date;
      run.count += 1;
      run.end = day.date;
      if (run.count > longest.count) {
        longest = { ...run };
      }
    } else {
      run = { count: 0, start: null, end: null };
    }
  }

  // Current streak: walk backwards from the latest day, allowing today to be 0 if yesterday was > 0
  let current = { count: 0, start: null, end: null };
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].count === 0) {
    idx -= 1;
  }
  while (idx >= 0 && days[idx].count > 0) {
    if (current.count === 0) current.end = days[idx].date;
    current.start = days[idx].date;
    current.count += 1;
    idx -= 1;
  }

  return { current, longest };
}

function aggregateLanguages(repos, excludeNames = []) {
  const excluded = new Set(excludeNames.map((n) => n.toLowerCase()));
  const totals = new Map();

  for (const repo of repos) {
    const edges = repo.languages?.edges ?? [];
    for (const edge of edges) {
      const name = edge.node?.name;
      if (!name || excluded.has(name.toLowerCase())) continue;
      const prev = totals.get(name) ?? { name, size: 0, color: edge.node?.color ?? '#26A641' };
      prev.size += edge.size ?? 0;
      totals.set(name, prev);
    }
  }

  const sorted = [...totals.values()].sort((a, b) => b.size - a.size);
  const grandTotal = sorted.reduce((sum, item) => sum + item.size, 0);
  if (grandTotal === 0) return [];

  const top = sorted.slice(0, 5);
  const rest = sorted.slice(5);
  const otherSize = rest.reduce((sum, item) => sum + item.size, 0);
  const buckets = [...top];
  if (otherSize > 0) {
    buckets.push({ name: 'Other', size: otherSize, color: '#6E7681' });
  }

  // Allocate exact 100 cells using largest-remainder method
  const exact = buckets.map((b) => ({
    name: b.name,
    color: b.color,
    bytes: b.size,
    rawPct: (b.size / grandTotal) * 100,
  }));
  const floored = exact.map((e) => ({
    ...e,
    cells: Math.floor(e.rawPct),
    rem: e.rawPct - Math.floor(e.rawPct),
  }));
  let remaining = 100 - floored.reduce((s, e) => s + e.cells, 0);
  const byRem = [...floored].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < remaining; i += 1) {
    byRem[i % byRem.length].cells += 1;
  }

  return floored.map((e) => ({
    name: e.name,
    color: e.color,
    bytes: e.bytes,
    percent: Number(e.rawPct.toFixed(1)),
    cells: e.cells,
  }));
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.log('No GITHUB_TOKEN provided — skipping live fetch. render.mjs will use labeled Sample data.');
    process.exit(0);
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const login = config.githubUsername;
  if (!login) {
    throw new Error('Missing githubUsername in profile/config.json');
  }

  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': `${login}-profile-cards`,
    },
    body: JSON.stringify({
      query: GRAPHQL_QUERY,
      variables: { login },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub GraphQL error ${res.status}: ${text}`);
  }

  const payload = await res.json();
  if (payload.errors?.length) {
    throw new Error(`GitHub GraphQL returned errors: ${JSON.stringify(payload.errors)}`);
  }

  const user = payload.data?.user;
  if (!user) {
    throw new Error(`GitHub user "${login}" not found`);
  }

  const contrib = user.contributionsCollection;
  const cal = contrib.contributionCalendar;
  const weeks = cal.weeks.map((w) =>
    w.contributionDays.map((d) => ({
      date: d.date,
      count: d.contributionCount,
      level: levelToNum(d.contributionLevel),
    }))
  );
  const allDays = weeks.flat();
  const streaks = computeStreaks(allDays);

  const repoNodes = user.repositories?.nodes ?? [];
  const totalStars = repoNodes.reduce((sum, r) => sum + (r.stargazerCount ?? 0), 0);

  const commitsTotal =
    (contrib.totalCommitContributions ?? 0) + (contrib.restrictedContributionsCount ?? 0);

  const output = {
    source: 'github-graphql',
    isSample: false,
    fetchedAt: new Date().toISOString(),
    login: user.login,
    stats: {
      commits: commitsTotal,
      prs: Math.max(user.pullRequests?.totalCount ?? 0, contrib.totalPullRequestContributions ?? 0),
      issues: Math.max(user.issues?.totalCount ?? 0, contrib.totalIssueContributions ?? 0),
      stars: totalStars,
      repos: user.repositories?.totalCount ?? repoNodes.length,
      followers: user.followers?.totalCount ?? 0,
    },
    languages: aggregateLanguages(repoNodes, config.excludeLanguages ?? []),
    streak: {
      totalContributions: cal.totalContributions ?? 0,
      current: streaks.current,
      longest: streaks.longest,
      rangeStart: allDays[0]?.date ?? null,
      rangeEnd: allDays[allDays.length - 1]?.date ?? null,
      weeks,
    },
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(
    `Fetched GitHub data for @${login}: ${output.stats.commits} commits, ${output.stats.repos} repos, ${output.streak.totalContributions} yearly contributions (longest streak: ${output.streak.longest.count}d).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
