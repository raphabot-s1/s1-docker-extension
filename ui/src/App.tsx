import React from 'react';
import Button from '@mui/material/Button';
import { createDockerDesktopClient } from '@docker/extension-api-client';
import { 
  Stack, 
  Typography, 
  CircularProgress, 
  FormControl, 
  InputLabel, 
  Select, 
  MenuItem, 
  Box, 
  SelectChangeEvent, 
  TextField, 
  Grid, 
  OutlinedInput, 
  InputAdornment, 
  Checkbox,
  FormControlLabel,
  FormHelperText
} from '@mui/material';

// Note: This line relies on Docker Desktop's presence as a host application.
// If you're running this React app in a browser, it won't work properly.
const client = createDockerDesktopClient();

function useDockerDesktopClient() {
  return client;
}

// Define a type for Docker images based on the expected structure
interface DockerImage {
  Id: string;
  RepoTags?: string[];
  Created: number;
  Size: number;
}

// Helper function to get display name for an image
function getImageDisplayName(image: DockerImage): string {
  if (!image.RepoTags || image.RepoTags.length === 0) {
    return `<none>:<none> (${image.Id.substring(7, 19)})`;
  }
  return image.RepoTags[0];
}

export function App() {
  // Image selection state
  const [images, setImages] = React.useState<DockerImage[]>([]);
  const [selectedImage, setSelectedImage] = React.useState<string>('');
  const [loading, setLoading] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);
  
  // Form fields state
  const [apiToken, setApiToken] = React.useState<string>('');
  const [showApiToken, setShowApiToken] = React.useState<boolean>(false);
  const [managementUrl, setManagementUrl] = React.useState<string>('https://usea1-purple.sentinelone.net');
  const [scopeType, setScopeType] = React.useState<'Account' | 'Site'>('Account');
  const [scopeId, setScopeId] = React.useState<string>('');
  const [tag, setTag] = React.useState<string>('');
  const [tagError, setTagError] = React.useState<string>('');
  
  const ddClient = useDockerDesktopClient();

  const fetchContainerImages = async () => {
    setLoading(true);
    setError(null);
    try {
      // Use the Docker Desktop API to list all images
      const result = await ddClient.docker.listImages();
      setImages(result as DockerImage[]);
    } catch (err: any) {
      console.error('Error fetching images:', err);
      setError(err.message || 'Failed to fetch container images');
    } finally {
      setLoading(false);
    }
  };

  const handleImageChange = (event: SelectChangeEvent) => {
    setSelectedImage(event.target.value);
  };

  const handleScopeTypeChange = (event: SelectChangeEvent) => {
    setScopeType(event.target.value as 'Account' | 'Site');
  };

  const handleTagChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setTag(value);
    
    // Validate tag format (KEY:VALUE)
    if (value && !value.includes(':')) {
      setTagError('Tag must be in format KEY:VALUE');
    } else {
      setTagError('');
    }
  };

  const toggleApiTokenVisibility = () => {
    setShowApiToken(!showApiToken);
  };

  const handleScan = () => {
    // Validate tag format before proceeding
    if (tag && !tag.includes(':')) {
      setTagError('Tag must be in format KEY:VALUE');
      return;
    }
    
    // Save form field values and image selection
    const scanConfig = {
      apiToken,
      managementUrl,
      scopeType,
      scopeId: scopeId ? parseInt(scopeId, 10) : undefined,
      tag,
      imageId: selectedImage,
    };
    
    // Log the configuration (just for demonstration)
    console.log('Scan configuration:', scanConfig);
    
    // This doesn't do anything else yet, as per requirements
  };

  // Fetch images when component mounts
  React.useEffect(() => {
    fetchContainerImages();
  }, []);

  return (
    <>
      <Typography variant="h3">Container Image Scanner</Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mt: 2, mb: 3 }}>
        Select a container image to scan for vulnerabilities and secrets.
      </Typography>
      
      {/* Configuration Form */}
      <Box sx={{ mb: 4 }}>
        <Typography variant="h6" sx={{ mb: 2 }}>Scanner Configuration</Typography>
        
        <Grid container spacing={3}>
          {/* API Token (masked) */}
          <Grid item xs={12} sm={6}>
            <FormControl variant="outlined" fullWidth required>
              <InputLabel htmlFor="api-token-input">API Token</InputLabel>
              <OutlinedInput
                id="api-token-input"
                type={showApiToken ? 'text' : 'password'}
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
                label="API Token"
              />
              <FormControlLabel
                control={
                  <Checkbox 
                    checked={showApiToken}
                    onChange={toggleApiTokenVisibility}
                    size="small"
                  />
                }
                label="Show token"
                sx={{ mt: 1 }}
              />
            </FormControl>
          </Grid>
          
          {/* Management URL */}
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Management URL"
              variant="outlined"
              value={managementUrl}
              onChange={(e) => setManagementUrl(e.target.value)}
              required
            />
          </Grid>
          
          {/* Scope Type */}
          <Grid item xs={12} sm={4}>
            <FormControl fullWidth required>
              <InputLabel id="scope-type-label">Scope Type</InputLabel>
              <Select
                labelId="scope-type-label"
                id="scope-type-select"
                value={scopeType}
                label="Scope Type"
                onChange={handleScopeTypeChange}
              >
                <MenuItem value="Account">Account</MenuItem>
                <MenuItem value="Site">Site</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          
          {/* Scope ID */}
          <Grid item xs={12} sm={4}>
            <TextField
              fullWidth
              label="Scope ID"
              variant="outlined"
              type="number"
              value={scopeId}
              onChange={(e) => setScopeId(e.target.value)}
              required
            />
          </Grid>
          
          {/* Tag */}
          <Grid item xs={12} sm={4}>
            <TextField
              fullWidth
              label="Tag (KEY:VALUE)"
              variant="outlined"
              value={tag}
              onChange={handleTagChange}
              error={!!tagError}
              helperText={tagError}
            />
          </Grid>
        </Grid>
      </Box>
      
      {/* Image Selection */}
      <Box sx={{ mb: 2 }}>
        <Typography variant="h6" sx={{ mb: 2 }}>Image Selection</Typography>
        
        <Button 
          variant="outlined" 
          onClick={fetchContainerImages} 
          sx={{ mb: 2 }}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : 'Refresh Images'}
        </Button>
      </Box>
      
      {error && (
        <Typography color="error" sx={{ mt: 2, mb: 2 }}>
          Error: {error}
        </Typography>
      )}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '20px' }}>
          <CircularProgress />
        </div>
      ) : (
        <Box sx={{ mt: 2 }}>
          <Stack direction="row" spacing={2} alignItems="center">
            <FormControl sx={{ minWidth: 300 }} fullWidth>
              <InputLabel id="image-select-label">Container Image</InputLabel>
              <Select
                labelId="image-select-label"
                id="image-select"
                value={selectedImage}
                label="Container Image"
                onChange={handleImageChange}
                disabled={images.length === 0}
              >
                {images.length === 0 ? (
                  <MenuItem value="">
                    <em>No images available</em>
                  </MenuItem>
                ) : (
                  images.map((image) => (
                    <MenuItem key={image.Id} value={image.Id}>
                      {getImageDisplayName(image)}
                    </MenuItem>
                  ))
                )}
              </Select>
            </FormControl>
            <Button 
              variant="contained" 
              color="primary"
              onClick={handleScan}
              disabled={!selectedImage || !apiToken || !managementUrl || !scopeId}
              sx={{ height: 56 }} // Match the height of the dropdown
            >
              Scan
            </Button>
          </Stack>
        </Box>
      )}
    </>
  );
}
