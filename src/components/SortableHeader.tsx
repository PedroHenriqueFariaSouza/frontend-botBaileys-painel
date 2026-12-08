import { TableCell, TableSortLabel } from "@mui/material";

interface SortableHeaderProps {
  label: string;
  active: boolean;
  direction: "asc" | "desc";
  onClick: () => void;
  align?: "left" | "center" | "right";
}

/** Cabeçalho acessível que alterna a ordenação da coluna. */
export default function SortableHeader({ label, active, direction, onClick, align }: SortableHeaderProps) {
  return (
    <TableCell sortDirection={active ? direction : false} align={align}>
      <TableSortLabel active={active} direction={active ? direction : "asc"} onClick={onClick}>
        {label}
      </TableSortLabel>
    </TableCell>
  );
}
