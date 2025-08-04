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
  FormHelperText,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Tooltip
} from '@mui/material';
import SettingsIcon from '@mui/icons-material/Settings';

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

// Define scan types
type ScanType = 'vulnerability' | 'secret';

export function App() {
  // Image selection state
  const [images, setImages] = React.useState<DockerImage[]>([]);
  const [selectedImage, setSelectedImage] = React.useState<string>('');
  const [selectedImageName, setSelectedImageName] = React.useState<string>('');
  const [loading, setLoading] = React.useState<boolean>(false);
  const [scanning, setScanning] = React.useState<boolean>(false);
  const [scanOutput, setScanOutput] = React.useState<string>('');
  const [error, setError] = React.useState<string | null>(null);
  const [creatingVolume, setCreatingVolume] = React.useState<boolean>(false);
  const [configDialogOpen, setConfigDialogOpen] = React.useState<boolean>(false);
  const [scanType, setScanType] = React.useState<ScanType>('vulnerability');
  
  // Form fields state
  const [apiToken, setApiToken] = React.useState<string>('');
  const [showApiToken, setShowApiToken] = React.useState<boolean>(false);
  const [managementUrl, setManagementUrl] = React.useState<string>('https://usea1-purple.sentinelone.net');
  const [scopeType, setScopeType] = React.useState<'ACCOUNT' | 'SITE'>('ACCOUNT');
  const [scopeId, setScopeId] = React.useState<string>('');
  const [tag, setTag] = React.useState<string>('');
  const [tagError, setTagError] = React.useState<string>('');
  
  // Constants
  const CACHE_VOLUME = "s1-docker-extension-cache";
  const CLI_IMAGE = "pingsafe/s1-shift-left-cli:0.5.1";

  const ddClient = useDockerDesktopClient();

  const fetchContainerImages = async () => {
    setLoading(true);
    setError(null);
    try {
      // Use the Docker Desktop API to list all images
      const result = await ddClient.docker.listImages();
      
      // Sort the images alphabetically by name
      const sortedImages = [...(result as DockerImage[])];
      sortedImages.sort((a, b) => {
        const aName = getImageDisplayName(a);
        const bName = getImageDisplayName(b);
        return aName.localeCompare(bName);
      });
      
      setImages(sortedImages);
    } catch (err: any) {
      console.error('Error fetching images:', err);
      setError(err.message || 'Failed to fetch container images');
    } finally {
      setLoading(false);
    }
  };

  const handleImageChange = (event: SelectChangeEvent) => {
    const imageId = event.target.value;
    setSelectedImage(imageId);
    
    // Find the selected image to get its name
    const image = images.find(img => img.Id === imageId);
    if (image) {
      const imageName = getImageDisplayName(image);
      setSelectedImageName(imageName);
    }
  };

  const handleScopeTypeChange = (event: SelectChangeEvent) => {
    setScopeType(event.target.value as 'ACCOUNT' | 'SITE');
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
    // Show toast notification to indicate scan is starting
    ddClient.desktopUI.toast.success(`Starting scan for ${selectedImageName}...`);
    
    // Clear any previous scan output
    setScanOutput('');
    
    // Trigger the scan
    triggerScan();
  };

  // Check if the cache volume exists
  async function checkForCacheVolume() {
    let exists = false;
    try {
      await ddClient.docker.cli.exec("volume", [
        "inspect",
        CACHE_VOLUME
      ]).then((result: any) => {
        console.log("Volume check result:", result);
        if (result.stdout !== "") {
          exists = true;
        }
      }).catch((err: Error) => {
        console.log("Volume doesn't exist:", err);
        exists = false;
      });
    } catch (error) {
      console.error("Error checking volume:", error);
      exists = false;
    }
    return exists;
  }

  // Create the cache volume and configure the CLI
  async function createCacheVolume() {
    let success = true;
    setCreatingVolume(true);
    try {
      // Create the volume
      await ddClient.docker.cli.exec("volume", ["create", CACHE_VOLUME])
        .then((result: any) => {
          if (result.stderr !== "") {
            console.error("Error creating volume:", result.stderr);
            success = false;
          }
        });
      
      // If volume was created successfully, run the config command
      if (success) {
        setScanOutput(prev => prev + "Configuring CLI...\n");
        
        // Run the config command in a container with the volume mounted
        const configResult = await ddClient.docker.cli.exec("run", [
          "--rm",
          "-v",
          "s1-docker-extension-cache:/root/.s1cns",
          CLI_IMAGE,
          "config",
          "--service-user-api-token",
          apiToken,
          "--management-console-url",
          managementUrl,
          "--scope-type",
          scopeType,
          "--scope-id",
          scopeId,
          "--tag",
          tag
        ]);
        
        // Check if config was successful
        if (configResult.stderr) {
          console.error("Error configuring CLI:", configResult.stderr);
          setScanOutput(prev => prev + `Error configuring CLI: ${configResult.stderr}\n`);
          success = false;
        } else {
          setScanOutput(prev => prev + "CLI configured successfully.\n");
        }
      }
    } catch (error) {
      console.error("Exception during volume creation or configuration:", error);
      success = false;
    } finally {
      setCreatingVolume(false);
    }
    return success;
  }

  // Function to run the actual Docker command
  const runScanCommand = async () => {
    let stdout = '';
    let stderr = '';
    
    // Determine the scan command based on selected scan type
    let scanCommand = '';
    
    if (scanType === 'vulnerability') {
      // Run vulnerability scan
      scanCommand = `scan vuln --docker-image ${selectedImageName}`;
    } else if (scanType === 'secret') {
      // For secret scan, just show a message that it's under development
      setScanOutput('Secret scanning feature is currently under development. Coming soon!');
      ddClient.desktopUI.toast.success('Secret scanning is coming soon!');
      setScanning(false);
      return; // Early return, don't execute Docker command
    }
    
    console.log(`Running ${scanType} scan command:`);
    
    // Prepare the Docker command parts with volume mounting
    const commandParts = [
      'run',
      '--rm',
      '-v',
      's1-docker-extension-cache:/root/.s1cns',  // Mount cache volume
      CLI_IMAGE,
      ...scanCommand.split(' ')
    ];

    try {
      setScanOutput('Scanning image ' + selectedImageName + '...\n');
      // Execute the Docker command
      await ddClient.docker.cli.exec(
        commandParts[0], commandParts.slice(1),
        {
          stream: {
            onOutput(data: any) {
              if (data.stdout) {
                stdout += data.stdout;
                setScanOutput(prev => prev + data.stdout);
              }
              if (data.stderr) {
                stderr += data.stderr;
                console.error('Stderr:', data.stderr);
              }
            },
            onError(error: any) {
              console.error('Command error:', error);
              setError(`An error occurred while scanning ${selectedImageName}`);
            },
            onClose(exitCode: number) {
              console.log('Command exit code:', exitCode);
              
              if (exitCode === 0) {
                ddClient.desktopUI.toast.success(
                  `Successfully scanned ${selectedImageName}`
                );
                processScanOutput(stdout);
              } else {
                ddClient.desktopUI.toast.error(
                  `Scan failed for ${selectedImageName}: ${stderr}`
                );
                setError(`Scan failed with exit code ${exitCode}`);
              }
            },
          },
        }
      );
    } catch (err: any) {
      console.error('Error executing command:', err);
      throw err;
    }
  };

  // Function to trigger the scanning process
  const triggerScan = async () => {
    if (!selectedImageName) {
      console.error('No image selected');
      return;
    }

    // Reset scan state
    setScanning(true);
    setScanOutput('');
    setError(null);

    try {
      // Check if volume exists, fail if it doesn't
      const volumeExists = await checkForCacheVolume();
      if (!volumeExists) {
        setError("Scanner is not configured. Please click 'Configure Scanner' to set up the scanner first.");
        setScanOutput("Error: Scanner is not configured. Please click the 'Configure Scanner' button above and provide the required configuration details.\n");
        ddClient.desktopUI.toast.error(
          `Scanner not configured. Please configure the scanner first.`
        );
        return;
      }

      await runScanCommand();
    } catch (err: any) {
      console.error('Error during scan:', err);
      setError(err.message || 'An error occurred during the scan process');
    } finally {
      setScanning(false);
    }
  };

  // Process the scan output
  const processScanOutput = (output: string) => {
    // For now, just set the output to state
    // In the future, this could parse the output and display it in a more structured way
    console.log('Processing scan output:', output);
    setScanOutput(output);
  };

  // Fetch images when component mounts
  React.useEffect(() => {
    fetchContainerImages();
  }, []);

  return (
    <>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
        <Typography variant="h3">Container Image Scanner</Typography>
        <Tooltip title="Configure Scanner">
          <IconButton 
            color="primary" 
            onClick={() => setConfigDialogOpen(true)}
            size="large"
          >
            <SettingsIcon fontSize="large" />
          </IconButton>
        </Tooltip>
      </Box>
      <Typography variant="body1" color="text.secondary" sx={{ mt: 2, mb: 3 }}>
        Select a container image to scan for vulnerabilities and secrets.
      </Typography>
      
      {/* Configuration Dialog */}
      <Dialog 
        open={configDialogOpen} 
        onClose={() => setConfigDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          Scanner Configuration
          <Box sx={{ position: 'absolute', right: 8, top: 8 }}>
            <Button onClick={() => setConfigDialogOpen(false)}>Close</Button>
          </Box>
        </DialogTitle>
        <DialogContent>
          <Grid container spacing={3} sx={{ mt: 0.5 }}>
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
                  <MenuItem value="ACCOUNT">Account</MenuItem>
                  <MenuItem value="SITE">Site</MenuItem>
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
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfigDialogOpen(false)} variant="outlined">
            Cancel
          </Button>
          <Button 
            onClick={async () => {
              // Close the dialog and show a loading message
              setConfigDialogOpen(false);
              ddClient.desktopUI.toast.success("Saving configuration and rebuilding cache...");
              setScanOutput('Applying new configuration...\n');
              
              try {
                // Check if the volume exists
                const volumeExists = await checkForCacheVolume();
                
                // If it exists, remove it
                if (volumeExists) {
                  await ddClient.docker.cli.exec("volume", ["rm", CACHE_VOLUME]);
                  setScanOutput(prev => prev + "Removed existing cache volume.\n");
                }
                
                // Create a new volume and apply configuration
                setScanOutput(prev => prev + "Creating new cache volume with updated configuration...\n");
                const success = await createCacheVolume();
                
                if (success) {
                  ddClient.desktopUI.toast.success("Configuration applied successfully!");
                  setScanOutput(prev => prev + "Configuration applied successfully. Ready to scan.\n");
                } else {
                  ddClient.desktopUI.toast.error("Failed to apply configuration. Please check your settings.");
                  setScanOutput(prev => prev + "Failed to apply configuration. Please check your settings.\n");
                }
              } catch (err) {
                console.error("Error while applying configuration:", err);
                ddClient.desktopUI.toast.error("Error applying configuration.");
                setScanOutput(prev => prev + `Error applying configuration: ${err}\n`);
              }
            }} 
            variant="contained"
            color="primary"
          >
            Save & Apply Configuration
          </Button>
        </DialogActions>
      </Dialog>
      
      {/* Main Controls */}
      <Box sx={{ mb: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="h6">Image Selection</Typography>
        <Button 
          variant="outlined" 
          onClick={fetchContainerImages} 
          disabled={loading}
          startIcon={loading ? <CircularProgress size={20} /> : undefined}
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
          {/* Scan Type Selection */}
          <Box sx={{ mb: 3, display: 'flex', justifyContent: 'flex-start', alignItems: 'center' }}>
            <Typography variant="subtitle1" sx={{ mr: 2 }}>Scan Type:</Typography>
            <Box sx={{ display: 'flex' }}>
              <Button 
                variant={scanType === 'vulnerability' ? 'contained' : 'outlined'}
                onClick={() => setScanType('vulnerability')}
                sx={{ mr: 1, minWidth: '120px' }}
              >
                Vulnerability
              </Button>
              <Button 
                variant={scanType === 'secret' ? 'contained' : 'outlined'}
                onClick={() => setScanType('secret')}
                sx={{ minWidth: '120px' }}
              >
                Secret
              </Button>
            </Box>
          </Box>

          <Stack direction="row" spacing={2} alignItems="center">
            <FormControl sx={{ minWidth: 300 }} fullWidth>
              <InputLabel id="image-select-label">Container Image</InputLabel>
              <Select
                labelId="image-select-label"
                id="image-select"
                value={selectedImage}
                label="Container Image"
                onChange={handleImageChange}
                disabled={images.length === 0 || scanning}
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
              disabled={!selectedImage || scanning || creatingVolume}
              sx={{ 
                height: 56, // Match the height of the dropdown
                position: 'relative',
                '&.Mui-disabled': {
                  bgcolor: (scanning || creatingVolume) ? 'primary.main' : undefined,
                  color: (scanning || creatingVolume) ? 'primary.contrastText' : undefined,
                  opacity: (scanning || creatingVolume) ? 0.8 : 0.5
                }
              }}
            >
              {scanning ? (
                <>
                  <CircularProgress 
                    size={24} 
                    sx={{ 
                      color: 'white',
                      position: 'absolute',
                      left: '10px'
                    }}
                  />
                  Scanning...
                </>
              ) : creatingVolume ? (
                <>
                  <CircularProgress 
                    size={24} 
                    sx={{ 
                      color: 'white',
                      position: 'absolute',
                      left: '10px'
                    }}
                  />
                  Configuring...
                </>
              ) : 'Scan'}
            </Button>
          </Stack>
        </Box>
      )}
      
      {/* Scan Output Section */}
      {/* Live Scan Output Section - Appears when scan starts */}
      {(scanning || scanOutput) && (
        <Box sx={{ mt: 4 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>
            {scanning ? (
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <span>Scanning in progress</span>
                <CircularProgress size={20} sx={{ ml: 2 }} />
              </Box>
            ) : (
              'Scan Results'
            )}
          </Typography>
          
          {/* Output Terminal */}
          <Box 
            sx={{
              p: 2,
              bgcolor: '#000',
              color: '#00FF00',
              borderRadius: 1,
              border: '1px solid',
              borderColor: 'divider',
              height: '400px',
              overflow: 'auto',
              fontFamily: 'monospace',
              fontSize: '0.875rem',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
              position: 'relative',
              scrollBehavior: 'smooth'
            }}
            id="scan-output-terminal"
            ref={(el: HTMLDivElement | null) => {
              // Auto-scroll to bottom when content changes
              if (el) {
                el.scrollTop = el.scrollHeight;
              }
            }}
          >
            {scanOutput || 'Starting scan...'}
            {scanning && <span className="cursor">█</span>}
          </Box>
          
          {/* Status information */}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1, color: 'text.secondary' }}>
            <Typography variant="caption">
              {scanning ? 'Command running...' : 'Command completed'}
            </Typography>
            <Typography variant="caption">
              Press ESC to cancel (not implemented yet)
            </Typography>
          </Box>
        </Box>
      )}
    </>
  );
}
