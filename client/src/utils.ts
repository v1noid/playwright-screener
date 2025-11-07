function makeBaseUrl(url: string) {
  return import.meta.env.DEV
    ? `http://localhost:4001${url}`
    : `https://screenerapi.v1noid.com${url}`;
}

export { makeBaseUrl };
