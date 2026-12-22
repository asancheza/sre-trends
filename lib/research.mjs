export const redditResearchLinks = ['sre', 'devops', 'kubernetes'].map((community) => ({
  platform: 'Reddit',
  label: `r/${community} · weekly top`,
  url: `https://www.reddit.com/r/${community}/top/?t=week`,
  note: 'Manual research link. No Reddit posts, votes, or comments were collected.',
}));
