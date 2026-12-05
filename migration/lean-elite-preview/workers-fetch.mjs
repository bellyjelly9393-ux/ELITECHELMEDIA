// The Workers runtime rejects fetch's redirect:"error", which the original handlers use. Without this
// they fall back to saved data without saying so. Same meaning: a redirect is never followed.
export function refusingRedirects(nativeFetch) {
  return async function fetchRefusingRedirects(input, init) {
    if (init?.redirect !== "error") return nativeFetch(input, init);
    const response = await nativeFetch(input, { ...init, redirect: "manual" });
    if (response.status >= 300 && response.status < 400) throw new TypeError("Redirect refused");
    return response;
  };
}
