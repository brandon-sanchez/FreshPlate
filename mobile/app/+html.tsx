import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';

/**
 * Builds the root HTML document for every page of the static web export.
 * Runs in Node.js during rendering, so no DOM or browser APIs are available.
 */
export default function Root({ children }: { children: React.ReactNode }) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />

        {/* Disables body scrolling on web so ScrollView works like it does on native */}
        <ScrollViewStyleReset />

        {/* Inline CSS prevents dark-mode background flicker before JS loads */}
        <style dangerouslySetInnerHTML={{ __html: responsiveBackground }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}

const responsiveBackground = `
body {
  background-color: #fff;
}
@media (prefers-color-scheme: dark) {
  body {
    background-color: #000;
  }
}`;
