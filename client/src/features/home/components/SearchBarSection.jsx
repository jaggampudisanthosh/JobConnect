import { MapPin, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/index.js';

export function SearchBarSection() {
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  const [location, setLocation] = useState('');
  const [workMode, setWorkMode] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (keyword.trim()) params.set('q', keyword.trim());
    if (location.trim()) params.set('location', location.trim());
    if (workMode) params.set('mode', workMode);

    const queryString = params.toString();
    navigate(queryString ? `/jobs?${queryString}` : '/jobs');
  };

  return (
    <section className="relative z-10 mx-auto -mt-8 max-w-6xl px-4 sm:px-6 lg:px-8">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-dark/10 bg-surface p-4 shadow-lg sm:p-5"
        aria-label="Job search form"
      >
        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label htmlFor="home-search-keyword" className="sr-only">
              Job title, skill, or keyword
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-dark/45"
                aria-hidden="true"
              />
              <input
                id="home-search-keyword"
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Role, skill, or keyword (e.g. React, Node.js)"
                className="w-full rounded-xl border border-dark/15 bg-background/50 py-3 pr-4 pl-10 text-sm text-dark placeholder:text-dark/45 focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="home-search-location" className="sr-only">
              Location
            </label>
            <div className="relative">
              <MapPin
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-dark/45"
                aria-hidden="true"
              />
              <input
                id="home-search-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="City or region"
                className="w-full rounded-xl border border-dark/15 bg-background/50 py-3 pr-4 pl-10 text-sm text-dark placeholder:text-dark/45 focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="home-search-mode" className="sr-only">
              Work arrangement
            </label>
            <select
              id="home-search-mode"
              value={workMode}
              onChange={(e) => setWorkMode(e.target.value)}
              className="w-full rounded-xl border border-dark/15 bg-background/50 px-3.5 py-3 text-sm text-dark focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="">All Modes</option>
              <option value="remote">Remote</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">On-site</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <Button type="submit" size="lg" className="w-full">
              Search Jobs
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
