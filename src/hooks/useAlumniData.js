import { useState, useEffect } from 'react';
import { isDemoMode } from '../services/supabase';
import { fetchAlumni } from '../services/alumni';

/** The alumni list. Only a signed-in admin may read it. */
export const useAlumniData = (adminEmail) => {
  const [alumniList, setAlumniList] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!adminEmail && !isDemoMode) {
      setAlumniList([]);
      return undefined;
    }
    let active = true;
    const load = async () => {
      try {
        const data = await fetchAlumni();
        if (active) setAlumniList(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Failed to load alumni records:', error);
      } finally {
        if (active) setLoading(false);
      }
    };
    setLoading(true);
    load();
    // Pick up new registrations while the dashboard is open.
    const timer = isDemoMode ? null : setInterval(load, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [adminEmail]);

  return { alumniList, setAlumniList, loading };
};
