/** Address of a printable document. `?format=html` for the page, `?download` to save the PDF. */
export const documentUrl = (type: string, id: string) => `/api/documents/${type}/${id}`;
