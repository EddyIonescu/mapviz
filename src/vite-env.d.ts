/// <reference types="vite/client" />

declare module '*.png' {
  const value: string;
  export default value;
}

declare module 'sql.js' {
  interface Database {
    exec(sql: string, params?: any[]): { columns: string[]; values: any[][] }[];
    close(): void;
  }
  interface SqlJsStatic {
    Database: new (data?: ArrayLike<number>) => Database;
  }
  export type { Database };
  export default function initSqlJs(config?: { locateFile?: (file: string) => string }): Promise<SqlJsStatic>;
}
