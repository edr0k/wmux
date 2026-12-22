// Fork: files OUTSIDE a terminal's folder that a clicked link may open in the
// code pane / notebook view. An allow-list, not "any text": the jail exists so
// a compromised renderer cannot read ~/.ssh or .env files — those stay out.
export const LOCAL_CODE_EXT = /\.(?:py|pyw|pyi|ipynb|json|csv|tsv|txt|log|js|mjs|cjs|ts|tsx|jsx|css|scss|ya?ml|toml|ini|sql|sh|ps1|bat|c|h|cpp|hpp|cs|java|go|rs|rb|php|r|lua|xml)$/i;
