document.addEventListener('DOMContentLoaded', () => {
  const profilesContainer = document.getElementById('profiles');
  const searchInput = document.getElementById('search');
  const searchButton = document.getElementById('searchButton');
  let profiles = [];

  // Fetch profiles from the API
  const fetchProfiles = async (query = '') => {
    try {
      const endpoint = query 
        ? `/api/profiles/search?q=${encodeURIComponent(query)}`
        : '/api/profiles';
      
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error('Failed to fetch profiles');
      
      profiles = await response.json();
      renderProfiles(profiles);
    } catch (error) {
      showError('Failed to load profiles: ' + error.message);
    }
  };

  // Render profiles to the DOM
  const renderProfiles = (profiles) => {
    if (!profiles.length) {
      profilesContainer.innerHTML = '<div class="loading">No profiles found</div>';
      return;
    }

    profilesContainer.innerHTML = profiles.map(profile => `
      <div class="profile-card">
        <div class="profile-header">
          <img 
            src="${profile.picture || 'https://www.gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y'}" 
            alt="${profile.name || 'Anonymous'}" 
            class="profile-picture"
            onerror="this.src='https://www.gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y'"
          >
          <div>
            <div class="profile-name">${profile.name || 'Anonymous'}</div>
            <div class="profile-pubkey">${truncatePubkey(profile.pubkey)}</div>
          </div>
        </div>
        ${profile.about ? `<div class="profile-about">${escapeHtml(profile.about)}</div>` : ''}
        <div class="profile-meta">
          <div class="meta-item">
            <i class="fas fa-clock"></i>
            <span>Updated ${formatDate(profile.updated_at)}</span>
          </div>
          <div class="meta-item">
            <i class="fas fa-link"></i>
            <span>IPFS: ${truncateIpfs(profile.ipfs_id)}</span>
          </div>
        </div>
      </div>
    `).join('');
  };

  // Helper functions
  const truncatePubkey = (pubkey) => {
    if (!pubkey) return '';
    return `${pubkey.slice(0, 8)}...${pubkey.slice(-8)}`;
  };

  const truncateIpfs = (ipfs) => {
    if (!ipfs) return 'Not available';
    return `${ipfs.slice(0, 6)}...${ipfs.slice(-6)}`;
  };

  const formatDate = (date) => {
    if (!date) return 'Unknown';
    return new Date(date).toLocaleString();
  };

  const escapeHtml = (unsafe) => {
    return unsafe
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  };

  const showError = (message) => {
    profilesContainer.innerHTML = `<div class="error">${message}</div>`;
  };

  // Event listeners
  searchButton.addEventListener('click', () => {
    fetchProfiles(searchInput.value.trim());
  });

  searchInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      fetchProfiles(searchInput.value.trim());
    }
  });

  // Initial load
  fetchProfiles();
});
