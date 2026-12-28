using MediaBrowser.Model.Plugins;

namespace Jellyflix.Planning.Configuration;

/// <summary>
/// Aucune option côté serveur : chaque utilisateur règle Jellyflix dans le panneau ⚙ du site.
/// (Jellyfin a besoin d'une classe de configuration pour initialiser le plugin.)
/// </summary>
public sealed class PluginConfiguration : BasePluginConfiguration
{
}
