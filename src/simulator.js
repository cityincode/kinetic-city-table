// A simulated Quest 3 in a furnished room, for testing without a headset. Loaded only on request.
export async function startSimulator(room, controls = true) {
  const [{ XRDevice, metaQuest3 }, { SyntheticEnvironmentModule }, { DevUI }] = await Promise.all([import('iwer'), import('@iwer/sem'), import('@iwer/devui')]);
  const device = new XRDevice(metaQuest3);
  device.installRuntime({ polyfillLayers: true, forceInstall: true });
  if (controls) device.installDevUI(DevUI);
  device.installSEM(SyntheticEnvironmentModule);
  await device.sem.loadDefaultEnvironment(room);
  return device;
}
