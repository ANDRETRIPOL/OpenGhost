// www.openghost.tech leads to the same page of openghost.tech.
export default {
 fetch(request) {
  const url = new URL(request.url);
  url.protocol = 'https:';
  url.host = 'openghost.tech';
  return Response.redirect(url.href, 301);
 },
};
