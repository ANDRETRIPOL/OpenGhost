// The website is plain files (site/build.cjs); only release.json is made here, so the page always offers the newest
// version without being put out again. GitHub is asked at most once in ten minutes; when it does not answer, the
// file made with the site stands in.
const RELEASES = 'https://api.github.com/repos/ANDRETRIPOL/OpenGhost/releases?per_page=20';
const KEEP = 600;

// The highest version among the releases that are out, betas included: GitHub's own "latest" leaves those out.
export function newest(releases) {
 const parts = release => release.tag_name.replace(/^v/, '').split('.').map(Number);
 return (Array.isArray(releases) ? releases : [])
  .filter(release => !release.draft && /^v?\d+\.\d+\.\d+$/.test(release.tag_name))
  .sort((a, b) => { const x = parts(a), y = parts(b); return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]; })[0] || null;
}

// How many stars the repository has, asked as rarely as the release.
const REPOSITORY = 'https://api.github.com/repos/ANDRETRIPOL/OpenGhost';

export default {
 async fetch(request, env) {
  if (new URL(request.url).pathname === '/stars.json') {
   try {
    const res = await fetch(REPOSITORY, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'OpenGhost-site' }, cf: { cacheTtlByStatus: { '200-299': KEEP, '400-599': 60 }, cacheEverything: true } });
    const stars = res.ok ? Number((await res.json()).stargazers_count) : 0;
    if (stars > 0) return Response.json({ stars }, { headers: { 'Cache-Control': `public, max-age=${KEEP}` } });
   } catch {}
   return env.ASSETS.fetch(request);
  }
  if (new URL(request.url).pathname !== '/release.json') return env.ASSETS.fetch(request);
  try {
   const res = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'OpenGhost-site' }, cf: { cacheTtlByStatus: { '200-299': KEEP, '400-599': 60 }, cacheEverything: true } });
   const release = res.ok ? newest(await res.json()) : null;
   if (release) return Response.json(release, { headers: { 'Cache-Control': `public, max-age=${KEEP}` } });
  } catch {}
  return env.ASSETS.fetch(request);
 },
};
