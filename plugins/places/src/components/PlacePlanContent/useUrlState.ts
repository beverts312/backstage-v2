import { useLocation, useNavigate } from 'react-router-dom';

type Changes = Record<string, string | string[] | undefined>;

/** The parameters of the URL, and ways to change some and keep the others. */
export function useUrlState() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  /** Where a link with the changes goes. `undefined` takes one out, and a list has it several times. */
  const hrefWith = (changes: Changes) => {
    const next = new URLSearchParams(search);
    for (const [name, value] of Object.entries(changes)) {
      if (typeof value === 'string') {
        next.set(name, value);
      } else {
        next.delete(name);
        value?.forEach(each => next.append(name, each));
      }
    }
    return next.size ? `${pathname}?${next}` : pathname;
  };
  return {
    get: (name: string) => params.get(name) ?? undefined,
    getAll: (name: string) => params.getAll(name),
    hrefWith,
    /** Changes them without adding to the browser's history. */
    replace: (changes: Changes) =>
      navigate(hrefWith(changes), { replace: true, preventScrollReset: true }),
  };
}
