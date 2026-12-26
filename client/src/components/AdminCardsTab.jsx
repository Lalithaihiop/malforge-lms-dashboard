import { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from './ui/Button';
import { Input, Select } from './ui/Input';
import { Badge } from './ui/Badge';
import { Table, Th, Td } from './ui/Table';
import CardItem from './CardItem';

const EMPTY_CARD = {
  title: '',
  description: '',
  serialNumber: '',
  complexity: 'Basics',
  section: 'modules',
  courseId: 'windows',
  githubUrl: '',
};

function FilterBar({ search, onSearch, filters, onFilter, onClear, resultCount, totalCount }) {
  const hasActiveFilter = search || filters.section || filters.complexity || filters.courseId;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center', padding: '0.75rem 1rem', background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', marginBottom: '1rem' }}>
      <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 180 }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-500)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
          <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          value={search}
          onChange={e => onSearch(e.target.value)}
          placeholder="Search by title or serial..."
          style={{ width: '100%', paddingLeft: '2rem', paddingRight: '0.75rem', height: 36, background: 'var(--bg-0)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', color: 'var(--text-100)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none' }}
        />
      </div>
      <div style={{ display: 'flex', gap: '0.35rem' }}>
        {[
          { v: '', label: 'All Courses' },
          { v: 'windows', label: 'Win Windows' },
          { v: 'android', label: 'And Android' }
        ].map(item => (
          <button key={item.v} onClick={() => onFilter('courseId', item.v)}
            style={{
              padding: '4px 12px', borderRadius: 'var(--r-full)', fontSize: '0.78rem', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', border: '1px solid', transition: 'all 0.15s',
              background: filters.courseId === item.v ? (item.v === 'android' ? 'rgba(16,185,129,0.15)' : 'rgba(6,182,212,0.15)') : 'var(--bg-0)',
              color: filters.courseId === item.v ? (item.v === 'android' ? '#10b981' : 'var(--accent-cyan)') : 'var(--text-400)',
              borderColor: filters.courseId === item.v ? (item.v === 'android' ? 'rgba(16,185,129,0.4)' : 'rgba(6,182,212,0.4)') : 'var(--border)',
            }}>
            {item.label}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: '0.35rem' }}>
        {['', 'modules', 'projects'].map(v => (
          <button key={v} onClick={() => onFilter('section', v)}
            style={{
              padding: '4px 12px', borderRadius: 'var(--r-full)', fontSize: '0.78rem', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', border: '1px solid', transition: 'all 0.15s',
              background: filters.section === v ? 'rgba(255, 255, 255, 0.1)' : 'var(--bg-0)',
              color: filters.section === v ? 'var(--text-100)' : 'var(--text-400)',
              borderColor: filters.section === v ? 'rgba(255, 255, 255, 0.3)' : 'var(--border)',
            }}>
            {v === '' ? 'All Types' : v === 'modules' ? 'Modules' : 'Projects'}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: '0.35rem' }}>
        {['', 'Basics', 'Medium', 'Hard'].map(v => {
          const colors = { Basics: { bg: 'var(--bg-2)', color: 'var(--text-300)', border: 'var(--border)' }, Medium: { bg: 'var(--success-dim)', color: 'var(--success)', border: 'rgba(16,185,129,0.3)' }, Hard: { bg: 'var(--accent-primary-dim)', color: 'var(--accent-primary)', border: 'rgba(239,68,68,0.3)' } };
          const isActive = filters.complexity === v;
          const c = v ? colors[v] : null;
          return (
            <button key={v} onClick={() => onFilter('complexity', v)}
              style={{
                padding: '4px 12px', borderRadius: 'var(--r-full)', fontSize: '0.78rem', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', border: '1px solid', transition: 'all 0.15s',
                background: isActive && c ? c.bg : isActive ? 'var(--bg-2)' : 'var(--bg-0)',
                color: isActive && c ? c.color : isActive ? 'var(--text-300)' : 'var(--text-400)',
                borderColor: isActive && c ? c.border : isActive ? 'var(--border)' : 'var(--border)',
              }}>
              {v === '' ? 'Any Level' : v}
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginLeft: 'auto' }}>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-400)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>
          {resultCount}/{totalCount} shown
        </span>
        <AnimatePresence>
          {hasActiveFilter && (
            <motion.button initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
              onClick={onClear}
              style={{ padding: '3px 10px', borderRadius: 'var(--r-full)', fontSize: '0.75rem', cursor: 'pointer', fontFamily: 'inherit', border: '1px solid var(--border)', background: 'var(--bg-0)', color: 'var(--text-300)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              Clear
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function AdminCardsTab({ authFetch, toast, cards, fetchCards, onDeleteRequest }) {
  const [searchParams] = useSearchParams();
  const urlSection = searchParams.get('section');
  const urlCourse = searchParams.get('courseId') || searchParams.get('course') || '';
  const activeSection = urlSection === 'projects' || urlSection === 'modules' ? urlSection : 'modules';

  const [cardForm, setCardForm] = useState({
    ...EMPTY_CARD,
    section: activeSection,
    courseId: urlCourse === 'android' ? 'android' : 'windows',
  });
  const [editingId, setEditingId] = useState(null);
  const [cardLoading, setCardLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({
    section: urlSection === 'projects' || urlSection === 'modules' ? urlSection : '',
    complexity: '',
    courseId: urlCourse || '',
  });

  const handleFilter = (key, value) => setFilters(f => ({ ...f, [key]: value }));
  const clearFilters = () => { setSearch(''); setFilters({ section: '', complexity: '', courseId: '' }); };

  useEffect(() => {
    if (urlSection === 'projects' || urlSection === 'modules') {
      if (!editingId) {
        setCardForm(prev => ({ ...prev, section: urlSection }));
      }
      setFilters(prev => ({ ...prev, section: urlSection }));
    }
    if (urlCourse) {
      if (!editingId) {
        setCardForm(prev => ({ ...prev, courseId: urlCourse }));
      }
      setFilters(prev => ({ ...prev, courseId: urlCourse }));
    }
  }, [urlSection, urlCourse, editingId]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter(card => {
      if (q && !card.title.toLowerCase().includes(q) && !card.serialNumber.toLowerCase().includes(q)) return false;
      if (filters.courseId && (card.courseId || 'windows') !== filters.courseId) return false;
      if (filters.section && card.section !== filters.section) return false;
      if (filters.complexity && card.complexity !== filters.complexity) return false;
      return true;
    });
  }, [cards, search, filters]);

  const handleCardChange = (e) => setCardForm({ ...cardForm, [e.target.name]: e.target.value });

  const handleCardSubmit = async (e) => {
    e.preventDefault();
    setCardLoading(true);
    try {
      const url = editingId ? `/cards/${editingId}` : '/cards';
      const method = editingId ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(cardForm) });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.errors?.map((err) => err.msg).join(', ') || data.message;
        throw new Error(msg);
      }
      toast.success(editingId ? 'Card updated' : 'Card created');
      setCardForm({
        ...EMPTY_CARD,
        section: (urlSection === 'projects' || urlSection === 'modules') ? urlSection : 'modules',
      });
      setEditingId(null);
      fetchCards();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCardLoading(false);
    }
  };

  const startEdit = (card) => {
    setEditingId(card._id);
    setCardForm({
      title: card.title,
      description: card.description,
      serialNumber: card.serialNumber,
      complexity: card.complexity,
      section: card.section,
      courseId: card.courseId || 'windows',
      githubUrl: card.githubUrl || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setCardForm({
      ...EMPTY_CARD,
      section: (urlSection === 'projects' || urlSection === 'modules') ? urlSection : 'modules',
    });
  };

  return (
    <div className="animate-fade-in">
      {!urlCourse && (
      <div className="admin-grid">
        <div className="admin-panel">
          <div className="admin-panel-title">
            {editingId ? 'Edit Card' : (cardForm.section === 'projects' ? 'Create New Project' : 'Create New Module')}
          </div>
          <form onSubmit={handleCardSubmit} id="card-form">
            <div style={{ marginBottom: '1rem' }}>
              <Input label="Title" name="title" value={cardForm.title} onChange={handleCardChange} placeholder={cardForm.section === 'projects' ? 'e.g. Android Rootkit Injector Framework' : 'e.g. Android Binder IPC Hijacking'} required />
            </div>
            <div className="form-group" style={{ marginBottom: '1rem' }}>
              <label className="form-label">Description</label>
              <textarea className="form-textarea" name="description" value={cardForm.description} onChange={handleCardChange} placeholder={cardForm.section === 'projects' ? 'What will the student build in this project?' : 'What will the student learn in this module?'} required style={{ height: '90px' }} />
            </div>
            <div className="form-row" style={{ marginBottom: '1rem' }}>
              <Select label="Target Course Curriculum" name="courseId" value={cardForm.courseId || 'windows'} onChange={handleCardChange} options={[
                { value: 'windows', label: 'Windows Offensive Security' },
                { value: 'android', label: 'Android Offensive Security' }
              ]} />
              <Input label="Serial Number" name="serialNumber" value={cardForm.serialNumber} onChange={handleCardChange} placeholder={cardForm.courseId === 'android' ? (cardForm.section === 'projects' ? 'AND-PRJ-001' : 'AND-MOD-001') : (cardForm.section === 'projects' ? 'WIN-PRJ-001' : 'WIN-MOD-001')} required />
            </div>
            <div className="form-row" style={{ marginBottom: '1.5rem' }}>
              <Select label="Complexity" name="complexity" value={cardForm.complexity} onChange={handleCardChange} options={[
                { value: 'Basics', label: 'Basics' },
                { value: 'Medium', label: 'Medium' },
                { value: 'Hard', label: 'Hard' }
              ]} />
            </div>
            <div style={{ marginBottom: '1.5rem' }}>
              <Input label="GitHub URL" name="githubUrl" value={cardForm.githubUrl} onChange={handleCardChange} placeholder="https://github.com/org/repo" required />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <Button type="submit" variant="primary" loading={cardLoading} id="btn-save-card">
                {editingId ? 'Update Content' : (cardForm.section === 'projects' ? 'Create Project Card' : 'Create Module Card')}
              </Button>
              {editingId && (
                <Button type="button" variant="ghost" onClick={cancelEdit}>Cancel Edit</Button>
              )}
            </div>
          </form>
        </div>
        <div className="admin-panel" style={{ background: 'transparent', borderColor: 'transparent' }}>
          <div className="admin-panel-title" style={{ borderColor: 'transparent', color: 'var(--text-400)' }}>
            Live Component Preview
          </div>
          <div style={{ maxWidth: '380px' }}>
            <CardItem card={{
              ...cardForm,
              title: cardForm.title || (cardForm.section === 'projects' ? 'Project Title Presentation' : 'Card Title Presentation'),
              description: cardForm.description || 'The description will map here.',
              serialNumber: cardForm.serialNumber || (cardForm.courseId === 'android' ? (cardForm.section === 'projects' ? 'AND-PRJ-000' : 'AND-MOD-000') : (cardForm.section === 'projects' ? 'WIN-PRJ-000' : 'WIN-MOD-000')),
              githubUrl: cardForm.githubUrl || '#'
            }} />
          </div>
        </div>
      </div>
      )}

      {(
        <div className="admin-table-section" id="cards-table">
          <div className="admin-table-header">
            <h2>All Published Content</h2>
            <span className="admin-table-count">{cards.length}</span>
          </div>
          <FilterBar search={search} onSearch={setSearch} filters={filters} onFilter={handleFilter} onClear={clearFilters} resultCount={filteredCards.length} totalCount={cards.length} />
          {cards.length === 0 ? (
            <div style={{ padding: '4rem 1rem', textAlign: 'center' }}>
              <h3>No content allocated</h3>
              <p>Use the form above to generate your first learning module or project card.</p>
            </div>
          ) : filteredCards.length === 0 ? (
            <div style={{ padding: '3rem 1rem', textAlign: 'center' }}>
              <h3>No cards match your filters</h3>
              <p>Try adjusting your search or clearing the active filters.</p>
              <button onClick={clearFilters}>Clear filters</button>
            </div>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Serial</Th>
                  <Th>Course Track</Th>
                  <Th>Structure Title</Th>
                  <Th>Section Category</Th>
                  <Th>Complexity Tier</Th>
                  <Th style={{ textAlign: 'right' }}>Admin Actions</Th>
                </tr>
              </thead>
              <tbody>
                <AnimatePresence>
                  {filteredCards.map((card) => {
                    const isAndroid = (card.courseId || 'windows') === 'android';
                    return (
                      <motion.tr key={card._id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} layout>
                        <Td><span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--text-400)' }}>{card.serialNumber}</span></Td>
                        <Td>
                          <span style={{ fontSize: '0.68rem', padding: '2px 7px', borderRadius: 'var(--r-full)', fontFamily: 'var(--font-mono)', fontWeight: 600, background: isAndroid ? 'rgba(16, 185, 129, 0.12)' : 'rgba(6, 182, 212, 0.12)', color: isAndroid ? '#10b981' : 'var(--accent-cyan)', border: `1px solid ${isAndroid ? 'rgba(16, 185, 129, 0.3)' : 'rgba(6, 182, 212, 0.3)'}` }}>
                            {isAndroid ? 'Android' : 'Windows'}
                          </span>
                        </Td>
                        <Td style={{ fontWeight: 600, color: 'var(--text-100)' }}>{card.title}</Td>
                        <Td style={{ textTransform: 'capitalize' }}>{card.section}</Td>
                        <Td><Badge variant={card.complexity.toLowerCase()}>{card.complexity}</Badge></Td>
                        <Td>
                          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                            <Button variant="secondary" size="sm" onClick={() => startEdit(card)}>Edit</Button>
                            <Button variant="danger" size="sm" onClick={() => onDeleteRequest(card._id, 'card')}>Delete</Button>
                          </div>
                        </Td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              </tbody>
            </Table>
          )}
        </div>
      )}
    </div>
  );
}
