import { useSearchParams } from 'react-router-dom';

/** One parameter of the URL. A change keeps the others, and adds no history. */
export function useSearchParam(name: string) {
  const [params, setParams] = useSearchParams();
  const set = (value: string | undefined) =>
    setParams(
      current => {
        const next = new URLSearchParams(current);
        if (value === undefined) {
          next.delete(name);
        } else {
          next.set(name, value);
        }
        return next;
      },
      { replace: true },
    );
  return [params.get(name) ?? undefined, set] as const;
}
