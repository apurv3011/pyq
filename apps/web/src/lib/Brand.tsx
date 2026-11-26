import { Link } from 'react-router-dom';
import { BrandMark } from './Icons';

export function Brand({ to = '/' }: { to?: string }) {
  return <Link to={to} className="brand"><BrandMark /><span className="brand-name">QuestionHour</span></Link>;
}
