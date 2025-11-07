function makeBaseUrl(url: string) {
  return import.meta.env.DEV ? `http://localhost:4001${url}` : url;
}

export { makeBaseUrl };
