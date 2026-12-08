import { useEffect, useMemo, useState } from "react";

type SortOrder = "asc" | "desc";

/** Ordena os registros e entrega somente a página visível da tabela. */
export function useTableView<T extends object>(rows: T[]) {
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [sortKey, setSortKey] = useState<keyof T | null>(null);
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    return [...rows].sort((a, b) => {
      const left = a[sortKey];
      const right = b[sortKey];
      const comparison = left == null ? (right == null ? 0 : -1)
        : right == null ? 1
        : typeof left === "number" && typeof right === "number" ? left - right
        : String(left).localeCompare(String(right), "pt-BR", { numeric: true, sensitivity: "base" });
      return sortOrder === "asc" ? comparison : -comparison;
    });
  }, [rows, sortKey, sortOrder]);

  useEffect(() => {
    const lastPage = Math.max(0, Math.ceil(rows.length / rowsPerPage) - 1);
    if (page > lastPage) setPage(lastPage);
  }, [page, rows.length, rowsPerPage]);

  return {
    rows: sortedRows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    count: rows.length,
    page,
    rowsPerPage,
    setPage,
    setRowsPerPage: (size: number) => { setRowsPerPage(size); setPage(0); },
    sortKey,
    sortOrder,
    requestSort: (key: keyof T) => {
      setSortOrder(sortKey === key && sortOrder === "asc" ? "desc" : "asc");
      setSortKey(key);
      setPage(0);
    },
  };
}
