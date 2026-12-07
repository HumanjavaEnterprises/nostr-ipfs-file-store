document.addEventListener('DOMContentLoaded', () => {
  const profilesContainer = document.getElementById('profiles');
  const searchInput = document.getElementById('search');
  const searchButton = document.getElementById('searchButton');
  const ws = new NostrWebSocket();
  let currentNpub = null;

  // Fetch profile from the API
  const fetchProfile = async (npub = '') => {
    if (!npub) {
      profilesContainer.innerHTML = '<div class="loading">Please enter an npub to search</div>';
      return;
    }

    try {
      const response = await fetch(`/api/profile/${encodeURIComponent(npub)}`);
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to fetch profile');
      }
      
      const data = await response.json();
      if (data.status === 'success') {
        // Unsubscribe from previous profile if exists
        if (currentNpub && currentNpub !== npub) {
          ws.unsubscribeFromProfile(currentNpub);
        }
        
        // Update current npub and subscribe to updates
        currentNpub = npub;
        ws.subscribeToProfile(npub);
        
        renderProfile(data.profile);
      } else {
        throw new Error(data.message || 'Failed to load profile');
      }
    } catch (error) {
      showError('Failed to load profile: ' + error.message);
    }
  };

  // Render profile to the DOM
  const renderProfile = (profile) => {
    if (!profile) {
      profilesContainer.innerHTML = '<div class="loading">No profile found</div>';
      return;
    }


    const html = `
      <div class="profile">
        <div class="banner"></div>
        <div class="profile-content">
          <div class="profile-picture-container">
            <img 
              src="${escapeHtml(profile.picture || '')}"
              class="profile-picture"
              alt="${escapeHtml(profile.name || 'Profile Picture')}"
            >
          </div>
          <div class="profile-info">
            <h2>${escapeHtml(profile.name || 'Anonymous')}</h2>
            <p class="username">@${escapeHtml(profile.username || 'anonymous')}</p>
            <p class="about">${escapeHtml(profile.about || '')}</p>
          </div>
        </div>
      </div>
    `;

    profilesContainer.innerHTML = html;
    // Set the banner through the DOM, not an inline style attribute (blocked by the CSP).
    const banner = profilesContainer.querySelector('.banner');
    if (banner) {
      if (profile.banner) {
        const safe = String(profile.banner).replace(/["\\\n\r]/g, encodeURIComponent);
        banner.style.backgroundImage = `url("${safe}")`;
      } else {
        banner.style.backgroundColor = '#2c3e50';
      }
    }
  };

  // Helper functions
  const escapeHtml = (unsafe) => {
    return unsafe
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  };

  const showError = (message) => {
    profilesContainer.innerHTML = `<div class="error">${escapeHtml(message)}</div>`;
  };

  // Event listeners
  searchButton.addEventListener('click', () => {
    fetchProfile(searchInput.value.trim());
  });

  searchInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      fetchProfile(searchInput.value.trim());
    }
  });

  // WebSocket event listeners
  window.addEventListener('profileUpdate', (event) => {
    const { npub, profile } = event.detail;
    if (npub === currentNpub) {
      renderProfile(profile);
    }
  });

  window.addEventListener('imageUpdate', (event) => {
    const { npub, cid } = event.detail;
    if (npub === currentNpub) {
      // Refresh the profile to get the updated image
      fetchProfile(npub);
    }
  });

  // Show initial message
  profilesContainer.innerHTML = '<div class="loading">Enter an npub to search for a profile</div>';
});
