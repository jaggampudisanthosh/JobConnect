import { useCallback, useEffect, useState } from 'react';
import { companyApi } from '../../../services/apiClient.js';

export const VERIFICATION_BADGE_MAP = {
  pending: { label: 'Pending', variant: 'warning' },
  under_review: { label: 'Under Review', variant: 'primary' },
  verified: { label: 'Verified', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'danger' },
  suspended: { label: 'Suspended', variant: 'danger' },
};

export function useRecruiterCompany() {
  const [companies, setCompanies] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await companyApi.listMine();
      const list = res.companies || [];
      setCompanies(list);
      setSelectedId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : list[0]?.id || '',
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    companyApi
      .listMine()
      .then((res) => {
        if (!active) return;
        const list = res.companies || [];
        setCompanies(list);
        setSelectedId((prev) =>
          prev && list.some((c) => c.id === prev) ? prev : list[0]?.id || '',
        );
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeCompany = companies.find((c) => c.id === selectedId) || null;

  return {
    companies,
    activeCompany,
    selectedId,
    setSelectedId,
    loading,
    error,
    reload,
  };
}
