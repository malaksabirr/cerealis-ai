import { Link } from "react-router";
import { EmptyState } from "../components/ui/primitives";

export default function NotFound() {
  return (
    <div className="card">
      <EmptyState title="Page introuvable">
        <Link to="/" className="text-emerald-400 hover:underline">Retour à l'Overview</Link>
      </EmptyState>
    </div>
  );
}
