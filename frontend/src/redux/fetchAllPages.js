export const ALL_PAGES_PAGE_SIZE = 500;

export const fetchAllPages = async (fetchWithBQ, buildUrl, resourceName) => {
  const results = [];

  for (let page = 1; ; page += 1) {
    const response = await fetchWithBQ({
      url: buildUrl(page),
      method: "GET",
    });
    if (response.error) return { error: response.error };

    const pageData = response.data?.data ?? response.data;
    if (!Array.isArray(pageData?.results)) {
      return {
        error: {
          status: "CUSTOM_ERROR",
          error: `The ${resourceName} API returned an invalid paginated response.`,
        },
      };
    }

    results.push(...pageData.results);
    if (!pageData.next) return { data: results };
    if (pageData.results.length === 0) {
      return {
        error: {
          status: "CUSTOM_ERROR",
          error: `The ${resourceName} API returned an empty page with more results available.`,
        },
      };
    }
  }
};
