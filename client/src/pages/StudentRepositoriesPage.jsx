import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, FolderGit2, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const COURSE_NAMES = { windows: 'Windows Security', android: 'Android Security' };

export default function StudentRepositoriesPage() {
  const { authFetch } = useAuth();
  const [repositories, setRepositories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const loadRepositories = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await authFetch('/repos');
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Repositories could not be loaded.');
      setRepositories(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Repositories could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => { loadRepositories(); }, [loadRepositories]);

  const filteredRepositories = repositories.filter(repository => {
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [repository.name, repository.description, repository.card?.title, repository.card?.serialNumber]
      .some(value => String(value || '').toLowerCase().includes(query));
  });

  return (
    <main className="page student-repositories-page">
      <header className="student-repositories-header">
        <div>
          <div className="student-repositories-eyebrow">LEARNING RESOURCES</div>
          <h1>Repositories</h1>
          <p>Browse code and project files available for your enrolled courses.</p>
        </div>
        <button type="button" className="student-repositories-refresh" onClick={loadRepositories} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </header>

      <div className="student-repositories-toolbar">
        <Search size={16} aria-hidden="true" />
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search repositories or projects" aria-label="Search repositories" />
        <span>{filteredRepositories.length} {filteredRepositories.length === 1 ? 'repository' : 'repositories'}</span>
      </div>

      {error ? (
        <section className="student-repositories-state is-error" role="alert">
          <h2>Repositories unavailable</h2><p>{error}</p>
          <button type="button" className="student-repositories-refresh" onClick={loadRepositories}><RefreshCw size={14} /> Try again</button>
        </section>
      ) : loading ? (
        <section className="student-repositories-state"><div className="spinner" /><p>Loading repositories…</p></section>
      ) : filteredRepositories.length === 0 ? (
        <section className="student-repositories-state">
          <FolderGit2 size={28} />
          <h2>{search ? 'No matching repositories' : 'No repositories yet'}</h2>
          <p>{search ? 'Try another search term.' : 'Repositories for your enrolled courses will appear here.'}</p>
        </section>
      ) : (
        <section className="student-repository-grid" aria-label="Your repositories">
          {filteredRepositories.map(repository => (
            <Link
              key={repository._id || repository.slug}
              to={`/repo/${repository.slug}`}
              state={{ returnTo: { pathname: '/repositories' } }}
              className="student-repository-card"
            >
              <div className="student-repository-card-top">
                <span className="student-repository-icon"><FolderGit2 size={18} /></span>
                <ArrowUpRight size={16} className="student-repository-open" />
              </div>
              <h2>{repository.name}</h2>
              <p className="student-repository-description">{repository.description || 'Course repository and learning files.'}</p>
              <div className="student-repository-meta">
                <span>{repository.card?.courseId ? COURSE_NAMES[repository.card.courseId] || repository.card.courseId : 'Course resource'}</span>
                <span>{repository.fileCount || 0} files</span>
              </div>
              {repository.card?.title && <div className="student-repository-project">{repository.card.title}</div>}
            </Link>
          ))}
        </section>
      )}
    </main>
  );
}
