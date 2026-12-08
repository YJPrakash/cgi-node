// TSX view with typed props and an optional (async) getProps() data loader.
import { hostname, userInfo } from 'os';
import type { ViewProps } from 'cgi-node';

type Props = ViewProps<{
  user?: string;
  host: string;
  account: string;
  items: string[];
}>;

// Runs before render; the result is merged into the props. May return a Promise.
export async function getProps(locals: Record<string, any>): Promise<Partial<Props>> {
  return {
    host: hostname(),
    account: userInfo().username,
    items: String(locals.items || 'ejs,jsx,tsx').split(','),
  };
}

export default function Dashboard({ user = 'guest', host, account, items }: Props) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <title>Dashboard</title>
      </head>
      <body>
        <h1>Dashboard for {user}</h1>
        <p>
          Rendered on <b>{host}</b> as <b>{account}</b>
        </p>
        <ul>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </body>
    </html>
  );
}
