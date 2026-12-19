import React from 'react';

/**
 * Returns `server` during server rendering and the first client render, then
 * `client` once the component mounts.
 */
export function useClientOnlyValue<S, C>(server: S, client: C): S | C {
  const [value, setValue] = React.useState<S | C>(server);
  React.useEffect(() => {
    setValue(client);
  }, [client]);

  return value;
}
